import { readdirSync, readFileSync } from 'node:fs';
import process from 'node:process';

const directory = process.argv[2] ?? 'platforms/android/app/build/test-results/testDebugUnitTest';
const unescape = (text) =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#10;/g, '\n')
    .replace(/&#13;/g, '\r')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

let files = [];
try {
  files = readdirSync(directory).filter((name) => name.endsWith('.xml'));
} catch {
  console.log(`::warning::No test reports in ${directory}.`);
  process.exit(0);
}

let printed = 0;
const emit = (text) => {
  if (printed >= 90 || !text.trim()) return;
  console.log(`::error::${text.trim().slice(0, 900).replaceAll('%', '%25')}`);
  printed++;
};

for (const file of files) {
  const xml = readFileSync(`${directory}/${file}`, 'utf8');
  // Report the failing test itself, not just the exception: the test name plus
  // the assertion text from the message attribute are what pinpoint the problem.
  const testcase = /<testcase\b[^>]*\bname="([^"]*)"[^>]*>([\s\S]*?)<\/testcase>/g;
  for (const match of xml.matchAll(testcase)) {
    const [, name, body] = match;
    if (!/<(failure|error)\b/.test(body)) continue;
    const message = /<(failure|error)\b[^>]*\bmessage="([^"]*)"/.exec(body);
    if (message) emit(`${name}: ${unescape(message[2])}`);
  }
  for (const match of xml.matchAll(/<(failure|error)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    for (const line of unescape(match[2]).split('\n')) {
      const text = line.trim();
      if (!text) continue;
      // Frames before the first compiler/JUnit boilerplate line carry the real location.
      if (printed >= 90) break;
      emit(text);
    }
  }
}
if (!printed) console.log('::error::A native test failed without writing an exception.');
