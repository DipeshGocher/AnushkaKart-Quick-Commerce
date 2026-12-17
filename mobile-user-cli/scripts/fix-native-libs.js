// Runs after `npm install`. @react-native-voice/voice ships an old build.gradle
// (jcenter, no namespace) that Gradle 9 cannot build; replace it with a fixed copy.
const fs = require('fs');
const path = require('path');
const target = path.join(__dirname, '..', 'node_modules', '@react-native-voice', 'voice', 'android', 'build.gradle');
const fixed = path.join(__dirname, '..', 'patches', 'react-native-voice.build.gradle');
if (fs.existsSync(target)) {
  fs.copyFileSync(fixed, target);
  console.log('fixed @react-native-voice/voice build.gradle');
}
