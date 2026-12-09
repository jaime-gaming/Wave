import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const versions = JSON.parse(read('platform-versions.json'));

test('technical identifiers are explicit and do not change the global release version', () => {
  assert.equal(versions.global, JSON.parse(read('package.json')).version);
  for (const [key, prefix] of Object.entries({
    web: 'web',
    windows: 'win',
    android: 'and',
    ios: 'ios',
    native: 'nat',
  })) {
    assert.match(versions[key], new RegExp(`^${prefix}\\d+\\.\\d+\\.\\d+$`), key);
  }
  assert.match(read('src/App.tsx'), /data-technical-version=\{technicalVersions\.web\}/);
});

test('native build metadata agrees with the technical identifiers', () => {
  const android = read('platforms/android/app/build.gradle.kts');
  assert.ok(android.includes(`\\"${versions.android}\\"`));
  assert.ok(android.includes(`\\"${versions.native}\\"`));
  const windows = read('platforms/windows/Wave.Windows/Wave.Windows.csproj');
  assert.ok(windows.includes(`Include="WaveTechnicalVersion" Value="${versions.windows}"`));
  assert.ok(windows.includes(`Include="WaveNativeVersion" Value="${versions.native}"`));
  const ios = read('platforms/ios/Wave/Info.plist');
  assert.ok(ios.includes(`<key>WaveTechnicalVersion</key>\n\t<string>${versions.ios}</string>`));
  assert.ok(ios.includes(`<key>WaveNativeVersion</key>\n\t<string>${versions.native}</string>`));
});

test('native About screens read technical versions from build metadata, not release labels', () => {
  const android = read(
    'platforms/android/app/src/main/java/io/github/jaimegaming/wave/ui/Screens.kt',
  );
  assert.match(android, /BuildConfig\.WAVE_TECHNICAL_VERSION/);
  assert.match(android, /BuildConfig\.WAVE_NATIVE_VERSION/);
  const ios = read('platforms/ios/Wave/App/Views/SettingsView.swift');
  assert.match(ios, /forInfoDictionaryKey: "WaveTechnicalVersion"/);
  assert.match(ios, /forInfoDictionaryKey: "WaveNativeVersion"/);
  const windows = read('platforms/windows/Wave.Windows/MainWindow.Settings.cs');
  assert.match(windows, /AssemblyMetadataAttribute/);
  assert.match(windows, /TryGetValue\("WaveTechnicalVersion"/);
  assert.match(windows, /TryGetValue\("WaveNativeVersion"/);
});
