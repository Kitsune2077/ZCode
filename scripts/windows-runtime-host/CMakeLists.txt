cmake_minimum_required(VERSION 3.20)
project(zcode_runtime_host LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
add_executable(zcode-runtime-host main.cpp)
add_executable(zcode-runtime-host-acceptance EXCLUDE_FROM_ALL acceptance.cpp)
add_executable(zcode-installer-process-helper installer-process-helper.cpp)
add_executable(zcode-update-signature EXCLUDE_FROM_ALL update-signature.cpp)
target_link_libraries(zcode-update-signature PRIVATE wintrust crypt32)
add_executable(zcode-installer-process-fixture EXCLUDE_FROM_ALL installer-process-fixture.cpp)
target_link_libraries(zcode-installer-process-fixture PRIVATE advapi32)
foreach(target zcode-runtime-host zcode-runtime-host-acceptance zcode-installer-process-helper zcode-installer-process-fixture zcode-update-signature)
  if(MSVC)
    target_compile_options(${target} PRIVATE /W4 /utf-8)
  else()
    target_compile_options(${target} PRIVATE -Wall -Wextra)
    target_link_options(${target} PRIVATE -municode -static)
  endif()
endforeach()

# fork 定制：mingw-w64 的 libwintrust 缺 Win10 引入的 CryptCATAdmin*（*2 后缀）导出
# （MSVC 的 wintrust.lib 有），交叉构建 update-signature 会 undefined reference
# （2026-12-10 run 111 实测）。由 build-windows-runtime-host.mjs 用 dlltool 现场生成
# 只含缺失符号的补充导入库，经 ZCODE_MINGW_WINTRUST_COMPAT 传入，接在系统库之后链接。
if(NOT MSVC AND DEFINED ZCODE_MINGW_WINTRUST_COMPAT)
  target_link_libraries(zcode-update-signature PRIVATE "${ZCODE_MINGW_WINTRUST_COMPAT}")
endif()
