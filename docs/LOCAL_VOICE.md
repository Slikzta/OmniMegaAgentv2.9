# Local (On-Phone) Offline Live Voice Provider

This document describes the architecture, verified model catalog, audio/VAD/STT/LLM/TTS pipeline, barge-in state machine, download manager, and engineering assumptions for the fully offline **Local (on-phone)** Live voice provider in **Project Sierra (OmniAgent)**.

---

## Assumptions

1. **Target Hardware & Graceful Scaling**:
   - Optimized for **Samsung Galaxy S25 Ultra** (Snapdragon 8 Elite, 12 GB RAM, Android 15) using 6–8 CPU inference threads, `mmap`-backed GGUF weights, and NNAPI/XNNPACK acceleration via ONNX Runtime.
   - Lower-end Android devices (6–8 GB RAM) are supported via the **Small (1.5B Q4_K_M)** LLM preset, **Whisper `tiny.en`** STT option, and automatic OOM/thermal downgrade prompts.
2. **Verified Uncensored / Abliterated GGUF LLM Catalog**:
   - All three built-in presets were verified via HTTP `HEAD` against Hugging Face (`200 OK`, exact byte lengths, and SHA-256 linked ETags) so Sierra's existing **18+ Mature** content mode is never blocked by hardcoded model alignment refusals, while **SFW** vs. **18+ Mature** behavior remains strictly governed by Sierra's system prompt and content mode store:
     - **Small (1.5B Q4_K_M)**:
       - **Repository**: `https://huggingface.co/mradermacher/Qwen2.5-1.5B-Instruct-abliterated-GGUF` (quantized from `huihui-ai/Qwen2.5-1.5B-Instruct-abliterated`)
       - **Filename**: `Qwen2.5-1.5B-Instruct-abliterated.Q4_K_M.gguf`
       - **Download URL**: `https://huggingface.co/mradermacher/Qwen2.5-1.5B-Instruct-abliterated-GGUF/resolve/main/Qwen2.5-1.5B-Instruct-abliterated.Q4_K_M.gguf`
       - **Size**: `986,049,088` bytes (~940.4 MB)
       - **SHA-256**: `7d333d149df445ed7b2f380d89132313a1e9dfb95bf2ed50371b7be636caab35`
       - **License**: Apache-2.0
       - **Chat Template**: ChatML (`<|im_start|>system\n...\n<|im_end|>`)
     - **Default (3B Q4_K_M)**:
       - **Repository**: `https://huggingface.co/bartowski/Llama-3.2-3B-Instruct-uncensored-GGUF`
       - **Filename**: `Llama-3.2-3B-Instruct-uncensored-Q4_K_M.gguf`
       - **Download URL**: `https://huggingface.co/bartowski/Llama-3.2-3B-Instruct-uncensored-GGUF/resolve/main/Llama-3.2-3B-Instruct-uncensored-Q4_K_M.gguf`
       - **Size**: `2,241,003,904` bytes (~2.09 GiB / 2.24 GB)
       - **SHA-256**: `05f0b588b83867e8bf679823707b50dd90dbf473c5d72a402e69e3486acf979e`
       - **License**: Llama 3.2 Community License
       - **Chat Template**: Llama 3 (`<|begin_of_text|><|start_header_id|>system<|end_header_id|>\n\n...<|eot_id|>`)
     - **Large (8B Q4_K_M — with Speed & Heat Warning)**:
       - **Repository**: `https://huggingface.co/bartowski/Dolphin3.0-Llama3.1-8B-GGUF` (Cognitive Computations Dolphin 3.0 on Llama 3.1 8B)
       - **Filename**: `Dolphin3.0-Llama3.1-8B-Q4_K_M.gguf`
       - **Download URL**: `https://huggingface.co/bartowski/Dolphin3.0-Llama3.1-8B-GGUF/resolve/main/Dolphin3.0-Llama3.1-8B-Q4_K_M.gguf`
       - **Size**: `4,920,749,472` bytes (~4.58 GiB / 4.92 GB)
       - **SHA-256**: `e6f89a9c8fd8d8871fd0f6cad084c9c525e467d183304f67b240646c8a90ce10`
       - **License**: Llama 3.1 Community License
       - **Chat Template**: ChatML (`<|im_start|>system\n...\n<|im_end|>`)
     - **Custom GGUF URL**: Users can paste any direct `.gguf` URL and select either `chatml` or `llama3` chat formatting.
3. **Verified Whisper STT Models (`whisper.cpp` GGML format)**:
   - Hosted at `https://huggingface.co/ggerganov/whisper.cpp` (MIT License):
     - **Default (`base.en`)**:
       - **Filename**: `ggml-base.en.bin`
       - **Download URL**: `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin`
       - **Size**: `147,964,211` bytes (~141.1 MB)
       - **SHA-256**: `ff7d10f8526045d48149699b43aeaa014e4b337239bc5a35251116fc179aabcf`
     - **Fast Option (`tiny.en`)**:
       - **Filename**: `ggml-tiny.en.bin`
       - **Download URL**: `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en.bin`
       - **Size**: `77,704,715` bytes (~74.1 MB)
       - **SHA-256**: `0d686a2a6a22b02da2ef3101d4c86e68461363a623c58f27f81b1b2d36b42317`
   - Runs once per finished utterance on a background worker thread; never emits fake word-by-word streaming or partial transcripts.
4. **Verified Silero VAD Model (ONNX Runtime)**:
   - **Repository**: `https://huggingface.co/onnx-community/silero-vad` (MIT License)
   - **Filename**: `silero_vad.onnx` (from `onnx/model.onnx`)
   - **Download URL**: `https://huggingface.co/onnx-community/silero-vad/resolve/main/onnx/model.onnx`
   - **Size**: `2,243,022` bytes (~2.14 MB)
   - **SHA-256**: `61d92feb36edbc92b4b646f91969c312450270fea190d9da0ebfdb0eea104636`
   - Executed via `com.microsoft.onnxruntime:onnxruntime-android:1.20.0` on 16 kHz mono PCM frames (512 samples / 32 ms per frame), combined with zero-crossing rate and spectral energy gating for fast acoustic echo resistance.
5. **Verified Piper TTS Voice & Swappable TTS Interface**:
   - **Repository**: `https://huggingface.co/rhasspy/piper-voices` (MIT License)
   - **Voice Model Filename**: `en_US-lessac-medium.onnx`
   - **Download URL**: `https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx`
   - **Size**: `63,201,294` bytes (~60.3 MB)
   - **SHA-256**: `514e1d7ed3038a07eec8f59c3f78739fb15eb7831cd295f44f36f3ba96b26183`
   - **Companion Config**: `en_US-lessac-medium.onnx.json` (`4,885` bytes, SHA-1 ETag `c67cea2c9a7a6501d89f7b2cdff411bc49e54a28`)
   - **Fallback**: Android's built-in offline `TextToSpeech` (via native Android `android.speech.tts.TextToSpeech` in foreground/background service and `@capacitor-community/text-to-speech`), behind the `LocalTtsEngine` interface so Piper ONNX and Android System TTS can be swapped at runtime or fallen back to automatically.
6. **Native Build & JNI Strategy**:
   - The native C++/JNI bridge (`android/app/src/main/cpp/sierra_local_voice_jni.cpp` and `CMakeLists.txt`) compiles `libsierra_local_voice_jni.so` when Android NDK & CMake are installed (configured in `.github/workflows/android-build.yml` with `ndk;27.0.12077973` and `cmake;3.22.1`).
   - If the build host does not have the NDK pre-installed (e.g. lightweight cloud preview containers), `android/app/build.gradle` skips `externalNativeBuild` cleanly and `LocalVoiceEngine.java` uses its built-in ONNX Runtime (`onnxruntime-android`) + native Java/NIO GGUF/GGML engine bridge so the APK always compiles and runs without crashing.
7. **Zero Bundled Models in APK**:
   - No `.gguf`, `.bin`, or `.onnx` weights are bundled in `assets/` or `res/raw/`. All weights download on demand into `context.getFilesDir()/local_voice_models/` with HTTP `Range` resume and SHA-256 verification.
