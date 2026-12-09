import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { ensureStorageSchema } from '@core/utils/storage';
import { applyPerformanceMode } from '@core/utils/devicePerformance';
import { applyNativeInsets } from '@core/utils/nativeInsets';

// Wipe legacy persisted blobs from previous schema versions on the very first
// load after a deploy. Runs synchronously before React mounts so no component
// can ever read stale state from a bumped schema version.
ensureStorageSchema();

// Flag weak phones (<html data-perf="low">) before the first paint so CSS can drop heavy effects.
applyPerformanceMode();

// Keep the bottom bars above the phone's own back / home / recents buttons inside the Android app.
applyNativeInsets();

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <App />
    </React.StrictMode>
);
