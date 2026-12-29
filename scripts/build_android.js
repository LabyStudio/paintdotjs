/*
 * paint.js, an unofficial JavaScript port of Paint.NET 3.36.7
 *
 * Original Paint.NET source:
 * Copyright (C) dotPDN LLC, Rick Brewster, and contributors.
 *
 * JavaScript port and port-specific changes:
 * Copyright (C) 2024-present LabyStudio.
 * https://github.com/LabyStudio
 *
 * The interface design and behavior target Paint.NET 5.2+.
 * Licensed under LICENSE.md. See NOTICE.md for full attribution.
 */

// Builds the Android APK from the web build in pages-dist.
// Usage: node ./scripts/build_android.js [debug|release]
// Run `npm run android:web` first, or use `npm run android` for both steps.

const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');

const root = path.resolve(__dirname, '..');
const androidRoot = path.join(root, 'android');
const buildType = process.argv[2] || 'debug';

if (buildType !== 'debug' && buildType !== 'release') {
    console.error(`Unknown build type "${buildType}". Use "debug" or "release".`);
    process.exit(1);
}

if (!fs.existsSync(path.join(root, 'pages-dist', 'index.html'))) {
    console.error('Missing pages-dist/index.html. Run `npm run android:web` first.');
    process.exit(1);
}

const hasSdkPath = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
    || fs.existsSync(path.join(androidRoot, 'local.properties'));
if (!hasSdkPath) {
    console.error('Set ANDROID_HOME to your Android SDK, or create android/local.properties with sdk.dir=...');
    process.exit(1);
}

const isWindows = process.platform === 'win32';
const task = buildType === 'release' ? 'assembleRelease' : 'assembleDebug';
const gradle = spawn(isWindows ? 'gradlew.bat' : './gradlew', [task], {
    cwd: androidRoot,
    stdio: 'inherit',
    shell: isWindows
});

gradle.once('error', error => {
    console.error(error);
    process.exitCode = 1;
});
gradle.once('exit', (code, signal) => {
    if (signal !== null) {
        process.kill(process.pid, signal);
        return;
    }
    process.exitCode = code ?? 1;
    if (code === 0) {
        let outputDir = path.join(androidRoot, 'app', 'build', 'outputs', 'apk', buildType);
        console.log(`APK written to ${path.relative(root, outputDir)}/`);
    }
});
