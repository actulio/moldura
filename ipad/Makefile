# Moldura for the jailbroken iPad mini 1 (armv7, iOS 8+). Build: npm run ipad:build (from the repo root)
# Needs: THEOS (../../jailbreak-ipad/theos), the iPhoneOS10.3 SDK (last with armv7) in $(THEOS)/sdks, and ld64 from cctools-port in
# $(THEOS)/toolchain/cctools (Apple's current linker can't link armv7). See docs/SETUP.md → "App do iPad".
# One-time SDK patch: theos/sdks' 10.3 libobjc.A.tbd lacks the 32-bit-only stret functions; append to its exports:
#   - archs: [ armv7, armv7s ]
#     symbols: [ _method_invoke_stret, _objc_msgSendSuper2_stret, _objc_msgSendSuper_stret, _objc_msgSend_stret ]

TARGET := iphone:clang:10.3:8.0
ARCHS := armv7
THEOS_PACKAGE_SCHEME :=
# Old dpkg on iOS 8 reads gzip, not xz/zstd.
THEOS_PLATFORM_DEB_COMPRESSION_TYPE := gzip
THEOS_PLATFORM_DEB_COMPRESSION_LEVEL := 9

CCTOOLS := $(THEOS)/toolchain/cctools
TARGET_CC := /usr/bin/clang
TARGET_CXX := /usr/bin/clang++
TARGET_LD := /usr/bin/clang
TARGET_CODESIGN := ldid

include $(THEOS)/makefiles/common.mk

APPLICATION_NAME = Moldura
Moldura_FILES = main.m MDAppDelegate.m MDFrameViewController.m
Moldura_FRAMEWORKS = UIKit Foundation CoreGraphics
# Manual retain/release: ARC before iOS 9 needs libarclite, which current toolchains don't ship.
# The 10.3 SDK's module maps are too old for current clang: plain #import headers.
Moldura_USE_MODULES = 0
Moldura_CFLAGS = -fno-objc-arc -Wno-deprecated-declarations
# -w: the 10.3 SDK's .tbd stubs list x86 slices, which makes ld64 warn "built for iOS Simulator" (harmless)
Moldura_LDFLAGS = -fuse-ld=$(CCTOOLS)/bin/arm-apple-darwin-ld -mlinker-version=957 -Wl,-w

include $(THEOS_MAKE_PATH)/application.mk

# The web frame (ES5) is built into the bundle's www/ folder.
before-all::
	@node ../scripts/build-frame.mjs --out Resources/www
