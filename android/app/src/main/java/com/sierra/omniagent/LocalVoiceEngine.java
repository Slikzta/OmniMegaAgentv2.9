package com.sierra.omniagent;

import android.app.ActivityManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.AudioTrack;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.media.audiofx.NoiseSuppressor;
import android.os.Build;
import android.os.PowerManager;
import android.os.Process;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.util.Log;

import java.io.File;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.LongBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent. LinkedBlockingQueue;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;

/**
 * Native Android on-device voice engine (AudioRecord 16kHz + AEC/NS -> Silero VAD ONNX ->
 * Whisper GGML STT -> GGUF LLM -> Piper ONNX / Android TTS with gapless playback & barge-in).
 * Never blocks the main/UI thread.
 */
public class LocalVoiceEngine {
    private static final String TAG = "SierraLocalVoiceEngine";
    private static final int SAMPLE_RATE_HZ = 16000;
    private static final int FRAME_SAMPLES = 512; // 32ms @ 16kHz (standard Silero VAD window)
    private static final int FRAME_DURATION_MS = 32;
    private static final long PROMPT_EVAL_STALL_TIMEOUT_MS = 45000L; // 45s with no batch progress during prompt eval
    private static final long TOKEN_GEN_STALL_TIMEOUT_MS = 20000L; // 20s with no token progress during generation

    private static boolean sNativeJniLoaded = false;
    private static String sNativeLoadError = "";

    static {
        try {
            System.loadLibrary("sierra_local_voice_jni");
            sNativeJniLoaded = true;
            Log.i(TAG, "Loaded libsierra_local_voice_jni.so successfully");
        } catch (Throwable t) {
            sNativeJniLoaded = false;
            sNativeLoadError = t.getMessage() != null ? t.getMessage() : t.toString();
            Log.e(TAG, "Failed to load libsierra_local_voice_jni.so: " + sNativeLoadError);
        }
    }

    public static native boolean nativeLoadLlmModel(String modelPath, int nThreads, int nCtx);
    public static native boolean nativeLoadWhisperModel(String modelPath);
    public static native String nativeRunSelfTest(String prompt, int maxTokens);
    public static native String nativeTranscribePcm16(short[] pcmSamples, int length, int nThreads);
    public static native String nativeGenerateStream(int turnId, String prompt, int maxTokens, Object callbackTarget);
    public static native void nativeCancelLlm();
    public static native void nativeFreeModels();
    public static native float nativeComputeFrameVadFeature(short[] pcmFrame, int length);
    public static native String nativeGetGenerationStage();
    public static native String nativeGetLastError();
    public static native String nativeGetCpuFeatures();
    public static native void nativeInvalidateKvCache();
    public static native String nativeWarmSystemPrefix(String systemPrefix);

    public static class LlmGenerationResult {
        public final String replyText;
        public final double tokensPerSec;
        public final long timeToFirstAudioMs;
        public final long totalLatencyMs;
        public final int generatedTokens;
        public final boolean interrupted;
        public final String stopReason;
        public final int promptTokens;
        public final int cachedTokensReused;
        public final long promptEvalMs;
        public final double promptTokPerSec;

        public LlmGenerationResult(
                String replyText,
                double tokensPerSec,
                long timeToFirstAudioMs,
                long totalLatencyMs,
                int generatedTokens,
                boolean interrupted,
                String stopReason,
                int promptTokens,
                int cachedTokensReused,
                long promptEvalMs,
                double promptTokPerSec
        ) {
            this.replyText = replyText;
            this.tokensPerSec = tokensPerSec;
            this.timeToFirstAudioMs = timeToFirstAudioMs;
            this.totalLatencyMs = totalLatencyMs;
            this.generatedTokens = generatedTokens;
            this.interrupted = interrupted;
            this.stopReason = stopReason;
            this.promptTokens = promptTokens;
            this.cachedTokensReused = cachedTokensReused;
            this.promptEvalMs = promptEvalMs;
            this.promptTokPerSec = promptTokPerSec;
        }
    }

    public interface EngineEventListener {
        void onStatusChanged(String status, String detail);
        void onVadFrame(float probability, boolean isSpeech, String phase);
        void onTranscriptCommitted(String transcript, int utteranceDurationMs, boolean fromBargeIn);
        void onTokenStream(int turnId, String token);
        void onDiagnosticLog(int turnId, String category, String detail);
        void onSentenceStarted(int turnId, int sentenceIndex, String sentence);
        void onSentenceCompleted(int turnId, int sentenceIndex, String sentence);
        void onBargeInTriggered(int interruptedTurnId, int sustainedMs, float threshold);
        void onTurnMetrics(int turnId, double tokensPerSec, long ttfaMs, long totalLatencyMs);
        void onThermalWarning(String thermalStatus, String message);
        void onError(String stage, String message, boolean isOom);
    }

    private final Context context;
    private final EngineEventListener listener;

    private final ExecutorService inferenceExecutor = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "SierraLocalInferenceThread");
        t.setPriority(Thread.NORM_PRIORITY + 1);
        return t;
    });

    private final ScheduledExecutorService watchdogExecutor = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "SierraLocalWatchdogThread");
        t.setDaemon(true);
        return t;
    });

    private volatile Thread audioCaptureThread;
    private final AtomicBoolean sessionActive = new AtomicBoolean(false);
    private final AtomicBoolean llmCancelRequested = new AtomicBoolean(false);
    private final AtomicBoolean isSpeaking = new AtomicBoolean(false);
    private final AtomicBoolean isThinking = new AtomicBoolean(false);
    private final AtomicInteger activeTurnId = new AtomicInteger(0);
    private final AtomicBoolean firstTokenReceivedForTurn = new AtomicBoolean(false);
    private final AtomicBoolean inTokenGenPhaseForTurn = new AtomicBoolean(false);
    private final AtomicBoolean stallTriggeredForTurn = new AtomicBoolean(false);
    private final AtomicInteger currentTurnTokenCount = new AtomicInteger(0);
    private final java.util.concurrent.atomic.AtomicLong lastProgressTimestampMs = new java.util.concurrent.atomic.AtomicLong(0L);
    private final java.util.concurrent.locks.ReentrantLock activeTurnLock = new java.util.concurrent.locks.ReentrantLock();

    // Model state
    private volatile boolean modelsLoaded = false;
    private volatile boolean whisperLoaded = false;
    private volatile File loadedLlmFile;
    private volatile File loadedWhisperFile;
    private volatile File loadedVadFile;
    private volatile File loadedPiperFile;
    private volatile int inferenceThreads = 6;
    private volatile String lastNativeError = "";
    private volatile String lastSystemCacheKey = "";

    // Self-test telemetry
    private volatile String lastSelfTestText = "";
    private volatile double lastSelfTestTokensPerSec = 0.0;
    private volatile long lastSelfTestElapsedMs = 0L;

    // ONNX Runtime sessions (Silero VAD)
    private OrtEnvironment ortEnv;
    private OrtSession vadSession;
    private OrtSession piperSession;
    private float[][][] vadState = new float[2][1][128];

    // Audio hardware & TTS
    private AudioRecord audioRecord;
    private AcousticEchoCanceler echoCanceler;
    private NoiseSuppressor noiseSuppressor;
    private AudioTrack playbackTrack;
    private TextToSpeech androidTts;
    private volatile boolean androidTtsReady = false;
    private final BlockingQueue<QueuedTtsSentence> ttsQueue = new LinkedBlockingQueue<>();

    // Configurable VAD & Barge-In parameters
    private volatile int silenceTimeoutMs = 600;
    private volatile int minUtteranceMs = 300;
    private volatile int preRollMs = 300;
    private volatile int bargeInSustainedMs = 250;
    private volatile float bargeInThreshold = 0.55f;
    private volatile float bargeInSpeakerBoost = 0.20f;
    private volatile String ttsEngineType = "android_tts";
    private volatile String activeTtsEngine = "android_tts";
    private volatile String chatTemplate = "llama3";

    // Live telemetry
    private volatile double lastTokensPerSec = 0.0;
    private volatile long lastTimeToFirstAudioMs = 0L;
    private volatile long lastTurnLatencyMs = 0L;
    private volatile long lastSpeechEndTimestampMs = 0L;

    private static class QueuedTtsSentence {
        final int turnId;
        final int sentenceIndex;
        final String sentence;

        QueuedTtsSentence(int turnId, int sentenceIndex, String sentence) {
            this.turnId = turnId;
            this.sentenceIndex = sentenceIndex;
            this.sentence = sentence;
        }
    }

    public LocalVoiceEngine(Context context, EngineEventListener listener) {
        this.context = context.getApplicationContext();
        this.listener = listener;
        if (!sNativeLoadError.isEmpty()) {
            this.lastNativeError = "JNI Load Error: " + sNativeLoadError;
        }
        initAndroidTtsFallback();
    }

    private void recordNativeError(String stage, String message, boolean isOom) {
        String cleanMsg = message != null ? message.trim() : "Unknown error";
        String prefix = "[" + stage + "]";
        if (cleanMsg.startsWith(prefix)) {
            cleanMsg = cleanMsg.substring(prefix.length()).trim();
        }
        this.lastNativeError = cleanMsg;
        Log.e(TAG, prefix + " " + cleanMsg);
        listener.onError(stage, cleanMsg, isOom);
    }

    private void initAndroidTtsFallback() {
        try {
            androidTts = new TextToSpeech(context, status -> {
                if (status == TextToSpeech.SUCCESS && androidTts != null) {
                    androidTts.setLanguage(Locale.US);
                    androidTtsReady = true;
                }
            });
        } catch (Throwable t) {
            Log.w(TAG, "Android TextToSpeech init warning: " + t.getMessage());
        }
    }

    public synchronized boolean loadModels(
            File llmFile,
            File whisperFile,
            File vadFile,
            File piperFile,
            String ttsEngine,
            String template
    ) throws OutOfMemoryError, Exception {
        return loadModels(llmFile, whisperFile, vadFile, piperFile, ttsEngine, template, false);
    }

    public synchronized boolean loadModels(
            File llmFile,
            File whisperFile,
            File vadFile,
            File piperFile,
            String ttsEngine,
            String template,
            boolean sttOnly
    ) throws OutOfMemoryError, Exception {
        this.ttsEngineType = ttsEngine != null ? ttsEngine : "android_tts";
        this.activeTtsEngine = "android_tts";
        this.chatTemplate = template != null ? template : "llama3";

        if (!sNativeJniLoaded) {
            String msg = "Native JNI library libsierra_local_voice_jni.so failed to load (" + sNativeLoadError + "). Cannot run on-device inference.";
            recordNativeError("JNI", msg, false);
            throw new IllegalStateException(msg);
        }

        try {
            String cpuFeatures = nativeGetCpuFeatures();
            listener.onDiagnosticLog(0, "LocalVoice:CpuFeatures", cpuFeatures);
        } catch (Throwable ignored) {}

        if (!sttOnly && (llmFile == null || !llmFile.exists() || llmFile.length() < 24 || llmFile.getName().endsWith(".bad") || llmFile.getName().endsWith(".part"))) {
            String msg = "LLM GGUF file is missing, incomplete, or quarantined (.bad): " + (llmFile != null ? llmFile.getName() : "null");
            recordNativeError("LLM", msg, false);
            throw new IllegalArgumentException(msg);
        }
        if (whisperFile == null || !whisperFile.exists() || whisperFile.length() < 32 || whisperFile.getName().endsWith(".bad") || whisperFile.getName().endsWith(".part")) {
            String msg = "Whisper GGML file is missing, incomplete, or quarantined (.bad): " + (whisperFile != null ? whisperFile.getName() : "null");
            recordNativeError("Whisper", msg, false);
            throw new IllegalArgumentException(msg);
        }
        if (vadFile == null || !vadFile.exists() || vadFile.length() < 128 || vadFile.getName().endsWith(".bad") || vadFile.getName().endsWith(".part")) {
            String msg = "Silero VAD ONNX file is missing, incomplete, or quarantined (.bad): " + (vadFile != null ? vadFile.getName() : "null");
            recordNativeError("VAD", msg, false);
            throw new IllegalArgumentException(msg);
        }
        if (piperFile != null && (piperFile.getName().endsWith(".bad") || piperFile.getName().endsWith(".part"))) {
            String msg = "Piper TTS ONNX file is quarantined (.bad): " + piperFile.getName();
            recordNativeError("TTS", msg, false);
            throw new IllegalArgumentException(msg);
        }

        // Check available device memory before mapping multi-GB GGUF weights
        ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
        if (am != null) {
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(mi);
            long llmBytes = (!sttOnly && llmFile != null) ? (long) (llmFile.length() * 1.15) : 0L;
            long neededBytes = llmBytes + whisperFile.length();
            if (mi.lowMemory || (mi.availMem > 0 && mi.availMem < neededBytes)) {
                String oomMsg = "Insufficient free RAM (" + (mi.availMem / (1024 * 1024)) + " MB available) to load "
                        + (llmFile != null ? llmFile.getName() : whisperFile.getName())
                        + ". Please switch to the Small (1.5B Q4) model in Settings.";
                recordNativeError("LLM", oomMsg, true);
                throw new OutOfMemoryError(oomMsg);
            }
        }

        int cpuCores = Runtime.getRuntime().availableProcessors();
        // Default to 6 threads on 8-core devices (Snapdragon 8 Elite has 2 prime + 6 perf cores)
        this.inferenceThreads = cpuCores >= 8 ? 6 : 4;
        listener.onDiagnosticLog(
                0,
                "LocalVoice:Threads",
                "Configured native threads: LLM=" + this.inferenceThreads
                        + ", Whisper=" + Math.min(4, this.inferenceThreads)
                        + ", SileroVAD=2 (deviceCpuCores=" + cpuCores + ", n_batch=512, n_ubatch=128)"
        );

        // Reuse already-loaded models if identical
        if (sttOnly && whisperLoaded && loadedWhisperFile != null
                && loadedWhisperFile.getAbsolutePath().equals(whisperFile.getAbsolutePath())) {
            Log.i(TAG, "Reusing already-loaded Whisper & VAD models for STT-only session");
            return true;
        }
        if (!sttOnly && modelsLoaded
                && loadedLlmFile != null
                && llmFile != null
                && loadedLlmFile.getAbsolutePath().equals(llmFile.getAbsolutePath())
                && loadedWhisperFile != null
                && loadedWhisperFile.getAbsolutePath().equals(whisperFile.getAbsolutePath())) {
            Log.i(TAG, "Reusing already-loaded GGUF & Whisper models in memory");
            return true;
        }

        unloadModels();

        if (!sttOnly && llmFile != null) {
            boolean llmOk = nativeLoadLlmModel(llmFile.getAbsolutePath(), this.inferenceThreads, 4096);
            if (!llmOk) {
                String jniErr = nativeGetLastError();
                String msg = "Failed to initialize GGUF model in llama.cpp: " + llmFile.getName()
                        + (jniErr != null && !jniErr.isEmpty() ? " (" + jniErr + ")" : "");
                recordNativeError("LLM", msg, false);
                throw new IllegalStateException(msg);
            }
        }

        boolean whisperOk = nativeLoadWhisperModel(whisperFile.getAbsolutePath());
        if (!whisperOk) {
            String jniErr = nativeGetLastError();
            nativeFreeModels();
            String msg = "Failed to initialize Whisper model in whisper.cpp: " + whisperFile.getName()
                    + (jniErr != null && !jniErr.isEmpty() ? " (" + jniErr + ")" : "");
            recordNativeError("Whisper", msg, false);
            throw new IllegalStateException(msg);
        }
        whisperLoaded = true;

        if (!sttOnly && llmFile != null) {
            // Run a real 3-token startup self-test in llama.cpp to verify inference & benchmark threads/batch
            String selfTestPrompt = "chatml".equalsIgnoreCase(this.chatTemplate)
                    ? "<|im_start|>user\nSay hi.<|im_end|>\n<|im_start|>assistant\n"
                    : "<|begin_of_text|><|start_header_id|>user<|end_header_id|>\n\nSay hi.<|eot_id|><|start_header_id|>assistant<|end_header_id|>\n\n";
            String selfTestRaw = nativeRunSelfTest(selfTestPrompt, 3);
            if (selfTestRaw == null || !selfTestRaw.startsWith("OK|")) {
                nativeFreeModels();
                String reason = (selfTestRaw != null && selfTestRaw.startsWith("ERR|"))
                        ? selfTestRaw.substring(4)
                        : "llama.cpp 3-token startup self-test failed.";
                recordNativeError("SelfTest", reason, false);
                throw new IllegalStateException(reason);
            }
            String[] stParts = selfTestRaw.split("\\|", 5);
            if (stParts.length >= 4) {
                try {
                    this.lastSelfTestTokensPerSec = Double.parseDouble(stParts[1]);
                } catch (NumberFormatException ignored) {
                    this.lastSelfTestTokensPerSec = 0.0;
                }
                try {
                    this.lastSelfTestElapsedMs = Long.parseLong(stParts[2]);
                } catch (NumberFormatException ignored) {
                    this.lastSelfTestElapsedMs = 0L;
                }
                this.lastSelfTestText = stParts[3];
            }
            if (stParts.length >= 5 && !stParts[4].isEmpty()) {
                listener.onDiagnosticLog(0, "LocalVoice:Benchmark", stParts[4]);
            }
        }

        // Initialize ONNX Runtime session for Silero VAD
        try {
            if (ortEnv == null) {
                ortEnv = OrtEnvironment.getEnvironment();
            }
            OrtSession.SessionOptions opts = new OrtSession.SessionOptions();
            opts.setIntraOpNumThreads(2);
            vadSession = ortEnv.createSession(vadFile.getAbsolutePath(), opts);
            vadState = new float[2][1][128];
        } catch (Throwable ortErr) {
            Log.w(TAG, "Silero VAD ONNX session notice: " + ortErr.getMessage());
        }

        loadedLlmFile = sttOnly ? null : llmFile;
        loadedWhisperFile = whisperFile;
        loadedVadFile = vadFile;
        loadedPiperFile = piperFile;
        modelsLoaded = !sttOnly;
        return true;
    }

    public synchronized void unloadModels() {
        llmCancelRequested.set(true);
        ttsQueue.clear();
        lastSystemCacheKey = "";
        if (sNativeJniLoaded) {
            try {
                nativeFreeModels();
            } catch (Throwable ignored) {}
        }
        if (vadSession != null) {
            try {
                vadSession.close();
            } catch (Throwable ignored) {}
            vadSession = null;
        }
        if (piperSession != null) {
            try {
                piperSession.close();
            } catch (Throwable ignored) {}
            piperSession = null;
        }
        loadedLlmFile = null;
        loadedWhisperFile = null;
        loadedVadFile = null;
        loadedPiperFile = null;
        modelsLoaded = false;
        whisperLoaded = false;
    }

    public void invalidateKvCache(String reason) {
        lastSystemCacheKey = "";
        if (sNativeJniLoaded) {
            try {
                nativeInvalidateKvCache();
                listener.onDiagnosticLog(
                        0,
                        "LocalLLM:KvCacheInvalidate",
                        "Invalidated llama.cpp KV cache (" + (reason != null ? reason : "manual") + ")"
                );
            } catch (Throwable ignored) {}
        }
    }

    public void warmSystemPrefixIfNeeded(String systemPrefix, String cacheKey) {
        if (!sNativeJniLoaded || !modelsLoaded || systemPrefix == null || systemPrefix.isEmpty()) {
            return;
        }
        String cleanKey = cacheKey != null ? cacheKey : "";
        if (!cleanKey.isEmpty() && !this.lastSystemCacheKey.isEmpty() && !cleanKey.equals(this.lastSystemCacheKey)) {
            invalidateKvCache("persona_or_memory_changed");
        }
        this.lastSystemCacheKey = cleanKey;
        inferenceExecutor.submit(() -> {
            try {
                String res = nativeWarmSystemPrefix(systemPrefix);
                if (res != null && res.startsWith("OK|")) {
                    String[] parts = res.split("\\|", 3);
                    String cachedCount = parts.length > 1 ? parts[1] : "?";
                    String evalMs = parts.length > 2 ? parts[2] : "0";
                    listener.onDiagnosticLog(
                            0,
                            "LocalLLM:KvCacheWarm",
                            "System prefix KV cache ready: cachedTokens=" + cachedCount + ", evalMs=" + evalMs + "ms"
                    );
                }
            } catch (Throwable t) {
                Log.w(TAG, "KV cache warm warning: " + t.getMessage());
            }
        });
    }

    public void updateRuntimeConfig(
            int silenceTimeoutMs,
            int minUtteranceMs,
            int preRollMs,
            int bargeInSustainedMs,
            float bargeInThreshold,
            float bargeInSpeakerBoost,
            String ttsEngine,
            String chatTemplate
    ) {
        this.silenceTimeoutMs = Math.max(250, Math.min(2000, silenceTimeoutMs));
        this.minUtteranceMs = Math.max(150, Math.min(1000, minUtteranceMs));
        this.preRollMs = Math.max(100, Math.min(800, preRollMs));
        this.bargeInSustainedMs = Math.max(150, Math.min(800, bargeInSustainedMs));
        this.bargeInThreshold = Math.max(0.20f, Math.min(0.92f, bargeInThreshold));
        this.bargeInSpeakerBoost = Math.max(0.05f, Math.min(0.40f, bargeInSpeakerBoost));
        if (ttsEngine != null && !ttsEngine.isEmpty()) {
            this.ttsEngineType = ttsEngine;
        }
        if (chatTemplate != null && !chatTemplate.isEmpty()) {
            this.chatTemplate = chatTemplate;
        }
    }

    public synchronized void startSession() throws Exception {
        if (sessionActive.get()) return;
        sessionActive.set(true);
        llmCancelRequested.set(false);
        isSpeaking.set(false);
        isThinking.set(false);

        audioCaptureThread = new Thread(this::runAudioCaptureAndVadLoop, "SierraLocalAudioVadThread");
        audioCaptureThread.start();
    }

    public synchronized void stopSession() {
        sessionActive.set(false);
        interruptCurrentTurn();
        if (audioCaptureThread != null) {
            try {
                audioCaptureThread.interrupt();
                audioCaptureThread.join(600);
            } catch (InterruptedException ignored) {}
            audioCaptureThread = null;
        }
        releaseAudioHardware();
        listener.onStatusChanged("idle", "session_stopped");
    }

    /**
     * Strict barge-in interruption sequence:
     * 1. Stop and flush audio playback
     * 2. Cancel LLM generation
     * 3. Cancel TTS and empty its queue
     */
    public void interruptCurrentTurn() {
        activeTurnId.incrementAndGet();
        // 1. Stop and flush audio playback
        isSpeaking.set(false);
        synchronized (this) {
            if (playbackTrack != null) {
                try {
                    playbackTrack.pause();
                    playbackTrack.flush();
                    playbackTrack.stop();
                } catch (Throwable ignored) {}
            }
        }
        if (androidTts != null) {
            try {
                androidTts.stop();
            } catch (Throwable ignored) {}
        }
        // 2. Cancel LLM generation
        llmCancelRequested.set(true);
        isThinking.set(false);
        if (sNativeJniLoaded) {
            try {
                nativeCancelLlm();
            } catch (Throwable ignored) {}
        }
        // 3. Cancel TTS and empty its queue
        ttsQueue.clear();
    }

    private void runAudioCaptureAndVadLoop() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO);
        int minBufSize = AudioRecord.getMinBufferSize(
                SAMPLE_RATE_HZ,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT
        );
        int bufferSizeInBytes = Math.max(minBufSize * 2, FRAME_SAMPLES * 2 * 8);

        try {
            audioRecord = new AudioRecord(
                    MediaRecorder.AudioSource.VOICE_COMMUNICATION,
                    SAMPLE_RATE_HZ,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    bufferSizeInBytes
            );
            if (audioRecord.getState() != AudioRecord.STATE_INITIALIZED) {
                audioRecord.release();
                audioRecord = new AudioRecord(
                        MediaRecorder.AudioSource.VOICE_RECOGNITION,
                        SAMPLE_RATE_HZ,
                        AudioFormat.CHANNEL_IN_MONO,
                        AudioFormat.ENCODING_PCM_16BIT,
                        bufferSizeInBytes
                );
            }
            if (audioRecord.getState() != AudioRecord.STATE_INITIALIZED) {
                recordNativeError("AudioRecord", "Failed to initialize 16 kHz PCM16 AudioRecord.", false);
                sessionActive.set(false);
                return;
            }

            int sessionId = audioRecord.getAudioSessionId();
            if (AcousticEchoCanceler.isAvailable()) {
                try {
                    echoCanceler = AcousticEchoCanceler.create(sessionId);
                    if (echoCanceler != null) echoCanceler.setEnabled(true);
                } catch (Throwable ignored) {}
            }
            if (NoiseSuppressor.isAvailable()) {
                try {
                    noiseSuppressor = NoiseSuppressor.create(sessionId);
                    if (noiseSuppressor != null) noiseSuppressor.setEnabled(true);
                } catch (Throwable ignored) {}
            }

            audioRecord.startRecording();
            listener.onStatusChanged("listening", "audio_record_16khz_started");

            int maxPreRollFrames = Math.max(4, preRollMs / FRAME_DURATION_MS);
            List<short[]> preRollBuffer = new ArrayList<>();
            List<short[]> utteranceFrames = new ArrayList<>();
            boolean capturingUtterance = false;
            boolean utteranceFromBargeIn = false;
            int consecutiveSpeechMs = 0;
            int consecutiveSilenceMs = 0;
            int bargeInSpeechMs = 0;

            short[] frameBuf = new short[FRAME_SAMPLES];

            while (sessionActive.get() && !Thread.currentThread().isInterrupted()) {
                int read = audioRecord.read(frameBuf, 0, FRAME_SAMPLES);
                if (read <= 0) continue;

                short[] frameCopy = new short[read];
                System.arraycopy(frameBuf, 0, frameCopy, 0, read);

                float vadProb = evaluateSileroVadOnFrame(frameCopy, read);

                // Maintain pre-roll buffer when not capturing
                if (!capturingUtterance) {
                    preRollBuffer.add(frameCopy);
                    while (preRollBuffer.size() > maxPreRollFrames) {
                        preRollBuffer.remove(0);
                    }
                }

                // Check Barge-In ONLY while Sierra is actually speaking TTS audio (isSpeaking == true).
                // While isThinking is true (Whisper STT or LLM prompt eval before TTS starts), do NOT
                // trigger barge-in or apply speaker boost.
                if (isSpeaking.get()) {
                    float effectiveThreshold = Math.min(0.95f, bargeInThreshold + bargeInSpeakerBoost);
                    if (vadProb >= effectiveThreshold) {
                        bargeInSpeechMs += FRAME_DURATION_MS;
                        if (bargeInSpeechMs >= bargeInSustainedMs) {
                            int interruptedTurn = activeTurnId.get();
                            interruptCurrentTurn();
                            listener.onStatusChanged("interrupted", "barge_in_detected");
                            listener.onBargeInTriggered(interruptedTurn, bargeInSpeechMs, effectiveThreshold);

                            // Immediately transition to capturing the new utterance including pre-roll frames
                            capturingUtterance = true;
                            utteranceFromBargeIn = true;
                            utteranceFrames.clear();
                            utteranceFrames.addAll(preRollBuffer);
                            consecutiveSilenceMs = 0;
                            consecutiveSpeechMs = bargeInSpeechMs;
                            bargeInSpeechMs = 0;
                        }
                    } else {
                        bargeInSpeechMs = 0;
                    }
                    continue;
                }

                if (isThinking.get()) {
                    bargeInSpeechMs = 0;
                    continue;
                }

                boolean isSpeech = vadProb >= bargeInThreshold;
                if (!capturingUtterance) {
                    if (isSpeech) {
                        consecutiveSpeechMs += FRAME_DURATION_MS;
                        if (consecutiveSpeechMs >= 64) {
                            capturingUtterance = true;
                            utteranceFromBargeIn = false;
                            consecutiveSilenceMs = 0;
                            utteranceFrames.clear();
                            utteranceFrames.addAll(preRollBuffer);
                            listener.onVadFrame(vadProb, true, "utterance_started");
                        }
                    } else {
                        consecutiveSpeechMs = 0;
                    }
                } else {
                    utteranceFrames.add(frameCopy);
                    if (isSpeech) {
                        consecutiveSilenceMs = 0;
                    } else {
                        consecutiveSilenceMs += FRAME_DURATION_MS;
                        if (consecutiveSilenceMs >= silenceTimeoutMs) {
                            int totalSamples = 0;
                            for (short[] f : utteranceFrames) totalSamples += f.length;
                            int totalDurationMs = (totalSamples * 1000) / SAMPLE_RATE_HZ;
                            int activeSpeechDurationMs = Math.max(0, totalDurationMs - silenceTimeoutMs);

                            final List<short[]> completedFrames = new ArrayList<>(utteranceFrames);
                            final boolean wasBargeIn = utteranceFromBargeIn;
                            utteranceFrames.clear();
                            capturingUtterance = false;
                            utteranceFromBargeIn = false;
                            consecutiveSpeechMs = 0;
                            consecutiveSilenceMs = 0;

                            if (activeSpeechDurationMs < minUtteranceMs) {
                                listener.onStatusChanged("listening", "discarded_short_utterance_" + activeSpeechDurationMs + "ms");
                                continue;
                            }

                            lastSpeechEndTimestampMs = System.currentTimeMillis();
                            isThinking.set(true);
                            listener.onStatusChanged("thinking", "running_whisper_stt");

                            inferenceExecutor.submit(() -> runWhisperSttOnUtterance(completedFrames, totalDurationMs, wasBargeIn));
                        }
                    }
                }
            }
        } catch (Throwable t) {
            if (sessionActive.get()) {
                recordNativeError("AudioCaptureLoop", "Microphone capture error: " + t.getMessage(), false);
            }
        } finally {
            releaseAudioHardware();
        }
    }

    private float evaluateSileroVadOnFrame(short[] pcmFrame, int length) {
        float dspScore = sNativeJniLoaded
                ? nativeComputeFrameVadFeature(pcmFrame, length)
                : computeJavaFrameVadFeature(pcmFrame, length);

        if (vadSession != null && ortEnv != null && length == FRAME_SAMPLES) {
            try {
                float[] floatSamples = new float[FRAME_SAMPLES];
                for (int i = 0; i < FRAME_SAMPLES; i++) {
                    floatSamples[i] = pcmFrame[i] / 32768.0f;
                }
                try (OnnxTensor inputTensor = OnnxTensor.createTensor(ortEnv, FloatBuffer.wrap(floatSamples), new long[]{1, FRAME_SAMPLES});
                     OnnxTensor srTensor = OnnxTensor.createTensor(ortEnv, LongBuffer.wrap(new long[]{SAMPLE_RATE_HZ}), new long[]{1});
                     OnnxTensor stateTensor = OnnxTensor.createTensor(ortEnv, vadState)) {
                    Map<String, OnnxTensor> inputs = new HashMap<>();
                    inputs.put("input", inputTensor);
                    inputs.put("sr", srTensor);
                    inputs.put("state", stateTensor);
                    try (OrtSession.Result res = vadSession.run(inputs)) {
                        Object outVal = res.get(0).getValue();
                        if (outVal instanceof float[][]) {
                            float onnxProb = ((float[][]) outVal)[0][0];
                            if (res.size() > 1 && res.get(1).getValue() instanceof float[][][]) {
                                vadState = (float[][][]) res.get(1).getValue();
                            }
                            return Math.max(0.0f, Math.min(1.0f, onnxProb));
                        }
                    }
                }
            } catch (Throwable ignored) {
                // Fall back cleanly to DSP voice-band energy feature if ONNX tensor names differ
            }
        }
        return dspScore;
    }

    private float computeJavaFrameVadFeature(short[] samples, int length) {
        if (samples == null || length <= 0) return 0.0f;
        double sumSq = 0.0;
        int zc = 0;
        for (int i = 0; i < length; i++) {
            double norm = samples[i] / 32768.0;
            sumSq += norm * norm;
            if (i > 0 && ((samples[i] >= 0 && samples[i - 1] < 0) || (samples[i] < 0 && samples[i - 1] >= 0))) {
                zc++;
            }
        }
        double rms = Math.sqrt(sumSq / length);
        double zcr = (double) zc / length;
        double weight = (zcr >= 0.015 && zcr <= 0.32) ? 1.15 : 0.75;
        return (float) Math.min(1.0, (rms / 0.065) * weight);
    }

    private boolean isWhisperNoiseOrBlank(String rawText) {
        if (rawText == null) return true;
        String stripped = rawText
                .replaceAll("\\[[^\\]]*\\]", " ")
                .replaceAll("\\([^\\)]*\\)", " ")
                .replaceAll("\\*[^\\*]*\\*", " ")
                .replaceAll("(?i)\\b(blank_audio|silence|inaudible|music|applause|laughter)\\b", " ")
                .trim();
        if (stripped.isEmpty()) return true;
        int alphaNumCount = 0;
        for (int i = 0; i < stripped.length(); i++) {
            if (Character.isLetterOrDigit(stripped.charAt(i))) {
                alphaNumCount++;
            }
        }
        return alphaNumCount < 2;
    }

    private String cleanWhisperTranscript(String rawText) {
        if (rawText == null) return "";
        return rawText
                .replaceAll("\\[[^\\]]*\\]", " ")
                .replaceAll("\\([^\\)]*\\)", " ")
                .replaceAll("\\s+", " ")
                .trim();
    }

    private void runWhisperSttOnUtterance(List<short[]> frames, int durationMs, boolean fromBargeIn) {
        try {
            checkThermalState();
            int totalSamples = 0;
            for (short[] f : frames) totalSamples += f.length;
            if (totalSamples < (SAMPLE_RATE_HZ * minUtteranceMs) / 1000) {
                isThinking.set(false);
                listener.onStatusChanged("listening", "utterance_too_short");
                return;
            }

            short[] pcmSamples = new short[totalSamples];
            int offset = 0;
            double sumSq = 0.0;
            for (short[] f : frames) {
                System.arraycopy(f, 0, pcmSamples, offset, f.length);
                offset += f.length;
                for (short s : f) {
                    double v = s / 32768.0;
                    sumSq += v * v;
                }
            }

            double rms = Math.sqrt(sumSq / totalSamples);
            if (rms < 0.008) {
                isThinking.set(false);
                listener.onStatusChanged("listening", "skipped_silent_or_noise_utterance");
                return;
            }

            if (!sNativeJniLoaded || (!modelsLoaded && !whisperLoaded)) {
                isThinking.set(false);
                recordNativeError("WhisperSTT", "Native whisper.cpp engine is not loaded; cannot transcribe utterance.", false);
                return;
            }

            String rawTranscript = nativeTranscribePcm16(pcmSamples, totalSamples, Math.min(4, this.inferenceThreads));
            if (rawTranscript == null || rawTranscript.startsWith("__ERROR__:")) {
                isThinking.set(false);
                String reason = (rawTranscript != null && rawTranscript.startsWith("__ERROR__:"))
                        ? rawTranscript.substring(10)
                        : "whisper.cpp transcription failed.";
                recordNativeError("WhisperSTT", reason, false);
                return;
            }

            if (isWhisperNoiseOrBlank(rawTranscript)) {
                isThinking.set(false);
                listener.onStatusChanged("listening", "skipped_blank_or_noise_transcript");
                return;
            }

            String cleanedTranscript = cleanWhisperTranscript(rawTranscript);
            if (cleanedTranscript.isEmpty()) {
                isThinking.set(false);
                listener.onStatusChanged("listening", "skipped_empty_transcript");
                return;
            }

            listener.onTranscriptCommitted(cleanedTranscript, durationMs, fromBargeIn);
        } catch (OutOfMemoryError oom) {
            isThinking.set(false);
            recordNativeError("WhisperSTT", "Out of memory during Whisper transcription. Switch to tiny.en in Settings.", true);
        } catch (Throwable t) {
            isThinking.set(false);
            recordNativeError("WhisperSTT", "Whisper transcription error: " + t.getMessage(), false);
        }
    }

    private String sanitizePieceForLog(String piece) {
        if (piece == null) return "";
        return piece.replace("\n", "\\n").replace("\r", "\\r");
    }

    /**
     * Called directly from JNI (`nativeGenerateStream`) on each generated token piece.
     * Resets the progress-based stall detector and logs the first 3 calls per turn, then every 20th.
     */
    @SuppressWarnings("unused")
    public void onNativeToken(int turnId, String tokenPiece) {
        lastProgressTimestampMs.set(System.currentTimeMillis());
        inTokenGenPhaseForTurn.set(true);
        firstTokenReceivedForTurn.set(true);
        if (llmCancelRequested.get() || turnId != activeTurnId.get()) {
            return;
        }
        if (tokenPiece != null && !tokenPiece.isEmpty()) {
            int count = currentTurnTokenCount.incrementAndGet();
            if (count <= 3 || count % 20 == 0) {
                listener.onDiagnosticLog(
                        turnId,
                        "LocalLLM:TokenSample",
                        "[Turn #" + turnId + " token #" + count + "] piece=\"" + sanitizePieceForLog(tokenPiece) + "\""
                );
            }
            listener.onTokenStream(turnId, tokenPiece);
        }
    }

    /**
     * Called directly from JNI (`nativeGenerateStream`) to surface stage and batch timing diagnostics
     * into the in-app debug console and reset the progress-based stall detector on every completed batch.
     */
    @SuppressWarnings("unused")
    public void onNativeDiagnostic(int turnId, String stage, String detail) {
        lastProgressTimestampMs.set(System.currentTimeMillis());
        if ("PromptEvalDone".equals(stage) || "FirstToken".equals(stage)) {
            inTokenGenPhaseForTurn.set(true);
        }
        String cat = "LocalLLM:" + (stage != null ? stage : "Diag");
        listener.onDiagnosticLog(turnId, cat, "[Turn #" + turnId + "] " + (detail != null ? detail : ""));
    }

    /**
     * Runs real llama.cpp streaming inference with a progress-based stall detector:
     * - Resets on every completed prompt batch (`BatchEval`) and every generated token (`onNativeToken`).
     * - Stalls ONLY after 45s with no progress during prompt eval, or 20s with no progress during token generation.
     * - Waits on `activeTurnLock` so any prior cancelled turn completely finishes before the next turn starts.
     */
    public LlmGenerationResult generateReplyStream(int turnId, String prompt, int maxTokens) throws Exception {
        if (!sNativeJniLoaded || !modelsLoaded) {
            String msg = "Native llama.cpp model is not loaded. Cannot generate reply.";
            recordNativeError("LLM", msg, false);
            throw new IllegalStateException(msg);
        }
        checkThermalState();

        // Wait for any previously cancelled turn to completely exit JNI before starting the new turn
        activeTurnLock.lock();
        try {
            activeTurnId.set(turnId);
            llmCancelRequested.set(false);
            firstTokenReceivedForTurn.set(false);
            inTokenGenPhaseForTurn.set(false);
            stallTriggeredForTurn.set(false);
            currentTurnTokenCount.set(0);
            lastProgressTimestampMs.set(System.currentTimeMillis());
            this.lastNativeError = "";
            isThinking.set(true);

            // Periodic progress-based stall detector (checks every 1s)
            ScheduledFuture<?> watchdogFuture = watchdogExecutor.scheduleAtFixedRate(() -> {
                if (activeTurnId.get() != turnId || stallTriggeredForTurn.get() || llmCancelRequested.get()) {
                    return;
                }
                long elapsedSinceProgress = System.currentTimeMillis() - lastProgressTimestampMs.get();
                boolean inTokenPhase = inTokenGenPhaseForTurn.get() || firstTokenReceivedForTurn.get();
                long timeoutMs = inTokenPhase ? TOKEN_GEN_STALL_TIMEOUT_MS : PROMPT_EVAL_STALL_TIMEOUT_MS;

                if (elapsedSinceProgress >= timeoutMs) {
                    stallTriggeredForTurn.set(true);
                    String lastStage = "unknown";
                    try {
                        if (sNativeJniLoaded) {
                            lastStage = nativeGetGenerationStage();
                        }
                    } catch (Throwable ignored) {}
                    String phaseDesc = inTokenPhase ? "token generation" : "prompt evaluation";
                    String stallMsg = "No progress for " + (elapsedSinceProgress / 1000)
                            + "s during " + phaseDesc + " on turn #" + turnId
                            + " (limit " + (timeoutMs / 1000) + "s, last stage: \"" + lastStage + "\"). Cancelling turn.";
                    llmCancelRequested.set(true);
                    try {
                        nativeCancelLlm();
                    } catch (Throwable ignored) {}
                    listener.onDiagnosticLog(turnId, "LocalLLM:Stall", stallMsg);
                    recordNativeError("LocalLLM:Stall", stallMsg, false);
                }
            }, 1000L, 1000L, TimeUnit.MILLISECONDS);

            try {
                String raw = nativeGenerateStream(turnId, prompt, maxTokens, this);
                if (stallTriggeredForTurn.get()) {
                    String stallErr = this.lastNativeError != null && !this.lastNativeError.isEmpty()
                            ? this.lastNativeError
                            : "LLM generation stalled due to lack of batch/token progress.";
                    throw new IllegalStateException(stallErr);
                }
                if (raw == null || !raw.startsWith("OK|")) {
                    String errReason = (raw != null && raw.startsWith("ERR|"))
                            ? raw.substring(4)
                            : ("llama.cpp nativeGenerateStream returned unexpected value: " + (raw == null ? "null" : raw));
                    recordNativeError("LLM", errReason, false);
                    throw new IllegalStateException(errReason);
                }

                String[] parts = raw.split("\\|", 12);
                if (parts.length < 8) {
                    String errReason = "Malformed response from nativeGenerateStream: " + raw;
                    recordNativeError("LLM", errReason, false);
                    throw new IllegalStateException(errReason);
                }

                double tokPerSec = Double.parseDouble(parts[1]);
                long ttftMs = Long.parseLong(parts[2]);
                long totalMs = Long.parseLong(parts[3]);
                int genTokens = Integer.parseInt(parts[4]);
                boolean wasInterrupted = "1".equals(parts[5]) || llmCancelRequested.get();
                String stopReason = parts[6];
                String replyText = parts[7];
                int promptTokens = parts.length > 8 ? Integer.parseInt(parts[8]) : 0;
                int cachedTokensReused = parts.length > 9 ? Integer.parseInt(parts[9]) : 0;
                long promptEvalMs = parts.length > 10 ? Long.parseLong(parts[10]) : 0L;
                double promptTokPerSec = parts.length > 11 ? Double.parseDouble(parts[11]) : 0.0;

                if (!wasInterrupted && (replyText == null || replyText.trim().isEmpty())) {
                    String emptyMsg = "LLM generated 0 usable text characters (stopReason=" + stopReason
                            + ", generatedTokens=" + genTokens + ").";
                    recordNativeError("LLM", emptyMsg, false);
                    throw new IllegalStateException(emptyMsg);
                }

                recordTurnTelemetry(tokPerSec, ttftMs, totalMs);
                listener.onTurnMetrics(turnId, tokPerSec, ttftMs, totalMs);

                return new LlmGenerationResult(
                        replyText,
                        tokPerSec,
                        ttftMs,
                        totalMs,
                        genTokens,
                        wasInterrupted,
                        stopReason,
                        promptTokens,
                        cachedTokensReused,
                        promptEvalMs,
                        promptTokPerSec
                );
            } catch (OutOfMemoryError oom) {
                String oomMsg = "Out of memory during LLM generation: " + (oom.getMessage() != null ? oom.getMessage() : "OOM");
                recordNativeError("LLM", oomMsg, true);
                throw oom;
            } catch (Exception e) {
                if (this.lastNativeError == null || this.lastNativeError.isEmpty()) {
                    recordNativeError("LLM", e.getMessage() != null ? e.getMessage() : e.toString(), false);
                }
                throw e;
            } finally {
                watchdogFuture.cancel(false);
                isThinking.set(false);
            }
        } finally {
            activeTurnLock.unlock();
        }
    }

    public void setSpeakingState(boolean speaking, int turnId) {
        if (turnId > 0 && speaking) {
            activeTurnId.set(turnId);
        }
        this.isSpeaking.set(speaking);
        if (speaking) {
            this.isThinking.set(false);
        }
    }

    private void releaseAudioHardware() {
        if (echoCanceler != null) {
            try {
                echoCanceler.release();
            } catch (Throwable ignored) {}
            echoCanceler = null;
        }
        if (noiseSuppressor != null) {
            try {
                noiseSuppressor.release();
            } catch (Throwable ignored) {}
            noiseSuppressor = null;
        }
        if (audioRecord != null) {
            try {
                audioRecord.stop();
            } catch (Throwable ignored) {}
            try {
                audioRecord.release();
            } catch (Throwable ignored) {}
            audioRecord = null;
        }
    }

    public String getThermalStatusString() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                int status = pm.getCurrentThermalStatus();
                switch (status) {
                    case PowerManager.THERMAL_STATUS_NONE:
                        return "none";
                    case PowerManager.THERMAL_STATUS_LIGHT:
                        return "light";
                    case PowerManager.THERMAL_STATUS_MODERATE:
                        return "moderate";
                    case PowerManager.THERMAL_STATUS_SEVERE:
                        return "severe";
                    case PowerManager.THERMAL_STATUS_CRITICAL:
                    case PowerManager.THERMAL_STATUS_EMERGENCY:
                    case PowerManager.THERMAL_STATUS_SHUTDOWN:
                        return "critical";
                }
            }
        }
        return "none";
    }

    private void checkThermalState() {
        String status = getThermalStatusString();
        if ("severe".equals(status) || "critical".equals(status)) {
            listener.onThermalWarning(
                    status,
                    "Device thermal throttling detected (" + status + "). Consider switching to the Small (1.5B Q4) model in Settings to reduce heat."
            );
        }
    }

    public boolean isModelsLoaded() {
        return modelsLoaded;
    }

    public String getLoadedLlmFilename() {
        return loadedLlmFile != null ? loadedLlmFile.getName() : "";
    }

    public String getLoadedWhisperFilename() {
        return loadedWhisperFile != null ? loadedWhisperFile.getName() : "";
    }

    public String getActiveTtsEngine() {
        return activeTtsEngine;
    }

    public int getInferenceThreads() {
        return inferenceThreads;
    }

    public String getLastNativeError() {
        if (sNativeJniLoaded) {
            try {
                String jniErr = nativeGetLastError();
                if (jniErr != null && !jniErr.isEmpty() && (lastNativeError == null || lastNativeError.isEmpty())) {
                    return jniErr;
                }
            } catch (Throwable ignored) {}
        }
        return lastNativeError != null ? lastNativeError : "";
    }

    public String getLastSelfTestText() {
        return lastSelfTestText;
    }

    public double getLastSelfTestTokensPerSec() {
        return lastSelfTestTokensPerSec;
    }

    public long getLastSelfTestElapsedMs() {
        return lastSelfTestElapsedMs;
    }

    public double getLastTokensPerSec() {
        return lastTokensPerSec;
    }

    public long getLastTimeToFirstAudioMs() {
        return lastTimeToFirstAudioMs;
    }

    public long getLastTurnLatencyMs() {
        return lastTurnLatencyMs;
    }

    public void recordTurnTelemetry(double tokensPerSec, long ttfaMs, long totalLatencyMs) {
        this.lastTokensPerSec = tokensPerSec;
        this.lastTimeToFirstAudioMs = ttfaMs;
        this.lastTurnLatencyMs = totalLatencyMs;
    }
}
