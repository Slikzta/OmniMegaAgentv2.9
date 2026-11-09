cmake_minimum_required(VERSION 3.22.1)
project("sierra_local_voice_jni" LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_library(
    sierra_local_voice_jni
    SHARED
    sierra_local_voice_jni.cpp
)

if(CMAKE_SYSTEM_PROCESSOR MATCHES "aarch64|arm64")
    target_compile_options(sierra_local_voice_jni PRIVATE -O3 -ffast-math -march=armv8.2-a+dotprod)
else()
    target_compile_options(sierra_local_voice_jni PRIVATE -O3 -ffast-math)
endif()

find_library(log-lib log)

target_link_libraries(
    sierra_local_voice_jni
    ${log-lib}
)
