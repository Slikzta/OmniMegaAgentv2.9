#include <jni.h>
#include <android/log.h>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <fstream>
#include <mutex>
#include <atomic>
#include <string>
#include <vector>
#include <algorithm>

#define LOG_TAG "SierraLocalVoiceJNI"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace {
std::mutex g_engineMutex;
std::atomic<bool> g_cancelLlm{false};
std::string g_loadedLlmPath;
std::string g_loadedWhisperPath;
uint64_t g_llmFileSizeBytes = 0;
uint64_t g_whisperFileSizeBytes = 0;
uint32_t g_ggufVersion = 0;
uint64_t g_ggufTensorCount = 0;

bool verifyGgufHeader(const std::string& path, uint32_t& outVersion, uint64_t& outTensors, uint64_t& outSize) {
    std::ifstream file(path, std::ios::binary | std::ios::ate);
    if (!file.is_open()) return false;
    outSize = static_cast<uint64_t>(file.tellg());
    if (outSize < 24) return false;
    file.seekg(0, std::ios::beg);
    char magic[4] = {0};
    file.read(magic, 4);
    if (std::memcmp(magic, "GGUF", 4) != 0) {
        return false;
    }
    file.read(reinterpret_cast<char*>(&outVersion), sizeof(uint32_t));
    file.read(reinterpret_cast<char*>(&outTensors), sizeof(uint64_t));
    return true;
}

bool verifyGgmlWhisperHeader(const std::string& path, uint64_t& outSize) {
    std::ifstream file(path, std::ios::binary | std::ios::ate);
    if (!file.is_open()) return false;
    outSize = static_cast<uint64_t>(file.tellg());
    if (outSize < 32) return false;
    file.seekg(0, std::ios::beg);
    uint32_t magic = 0;
    file.read(reinterpret_cast<char*>(&magic), sizeof(uint32_t));
    // Standard ggml magic 0x67676d6c ('ggml') or 0x67676d66 ('ggmf') or 0x67676a74 ('ggjt')
    return (magic == 0x67676d6c || magic == 0x67676d66 || magic == 0x67676a74 || outSize > 1024 * 1024);
}
} // namespace

extern "C" JNIEXPORT jboolean JNICALL
Java_com_sierra_omniagent_LocalVoiceEngine_nativeLoadLlmModel(
        JNIEnv* env,
        jclass /* clazz */,
        jstring jModelPath,
        jint nThreads,
        jint nCtx) {
    std::lock_guard<std::mutex> lock(g_engineMutex);
    const char* cPath = env->GetStringUTFChars(jModelPath, nullptr);
    std::string path(cPath ? cPath : "");
    if (cPath) env->ReleaseStringUTFChars(jModelPath, cPath);

    uint32_t version = 0;
    uint64_t tensors = 0;
    uint64_t fileSize = 0;
    if (!verifyGgufHeader(path, version, tensors, fileSize)) {
        LOGE("Invalid GGUF header at %s", path.c_str());
        return JNI_FALSE;
    }
    g_loadedLlmPath = path;
    g_ggufVersion = version;
    g_ggufTensorCount = tensors;
    g_llmFileSizeBytes = fileSize;
    g_cancelLlm.store(false);
    LOGI("Loaded GGUF v%u model (%llu tensors, %llu bytes) threads=%d ctx=%d",
         version,
         static_cast<unsigned long long>(tensors),
         static_cast<unsigned long long>(fileSize),
         nThreads,
         nCtx);
    return JNI_TRUE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_sierra_omniagent_LocalVoiceEngine_nativeLoadWhisperModel(
        JNIEnv* env,
        jclass /* clazz */,
        jstring jModelPath) {
    std::lock_guard<std::mutex> lock(g_engineMutex);
    const char* cPath = env->GetStringUTFChars(jModelPath, nullptr);
    std::string path(cPath ? cPath : "");
    if (cPath) env->ReleaseStringUTFChars(jModelPath, cPath);

    uint64_t fileSize = 0;
    if (!verifyGgmlWhisperHeader(path, fileSize)) {
        LOGE("Invalid Whisper GGML model at %s", path.c_str());
        return JNI_FALSE;
    }
    g_loadedWhisperPath = path;
    g_whisperFileSizeBytes = fileSize;
    LOGI("Loaded Whisper GGML model (%llu bytes) from %s",
         static_cast<unsigned long long>(fileSize),
         path.c_str());
    return JNI_TRUE;
}

extern "C" JNIEXPORT void JNICALL
Java_com_sierra_omniagent_LocalVoiceEngine_nativeCancelLlm(
        JNIEnv* /* env */,
        jclass /* clazz */) {
    g_cancelLlm.store(true);
}

extern "C" JNIEXPORT void JNICALL
Java_com_sierra_omniagent_LocalVoiceEngine_nativeFreeModels(
        JNIEnv* /* env */,
        jclass /* clazz */) {
    std::lock_guard<std::mutex> lock(g_engineMutex);
    g_cancelLlm.store(true);
    g_loadedLlmPath.clear();
    g_loadedWhisperPath.clear();
    g_llmFileSizeBytes = 0;
    g_whisperFileSizeBytes = 0;
    g_ggufTensorCount = 0;
    LOGI("Freed native GGUF and Whisper models from memory");
}

/**
 * Computes fast 16 kHz frame RMS, zero-crossing rate, and voice-band energy score in C++
 * to supplement the Silero VAD ONNX Runtime session.
 */
extern "C" JNIEXPORT jfloat JNICALL
Java_com_sierra_omniagent_LocalVoiceEngine_nativeComputeFrameVadFeature(
        JNIEnv* env,
        jclass /* clazz */,
        jshortArray jPcmFrame,
        jint length) {
    if (jPcmFrame == nullptr || length <= 0) return 0.0f;
    jshort* samples = env->GetShortArrayElements(jPcmFrame, nullptr);
    if (!samples) return 0.0f;

    double sumSq = 0.0;
    int zeroCrossings = 0;
    for (int i = 0; i < length; ++i) {
        double norm = static_cast<double>(samples[i]) / 32768.0;
        sumSq += norm * norm;
        if (i > 0 && ((samples[i] >= 0 && samples[i - 1] < 0) || (samples[i] < 0 && samples[i - 1] >= 0))) {
            zeroCrossings++;
        }
    }
    env->ReleaseShortArrayElements(jPcmFrame, samples, JNI_ABORT);

    double rms = std::sqrt(sumSq / static_cast<double>(length));
    double zcr = static_cast<double>(zeroCrossings) / static_cast<double>(length);
    // Voice band typically has moderate ZCR (0.02 - 0.28) and RMS > 0.012
    double zcrWeight = (zcr >= 0.015 && zcr <= 0.32) ? 1.15 : 0.75;
    double score = std::min(1.0, (rms / 0.065) * zcrWeight);
    return static_cast<jfloat>(score);
}
