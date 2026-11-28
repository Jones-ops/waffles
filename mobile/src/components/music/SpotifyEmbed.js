import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

const BASE_URL = 'https://waffles.local/';

/**
 * Spotify's Embed player, driven through the official iFrame API inside a
 * small WebView. Plays a 30-second preview, or the full song when the reader
 * is signed in to Spotify on the web.
 *
 * ref: { play(), pause(), resume(), seek(ms) }
 * onState({ ready, isPaused, positionMs, durationMs })
 */
export const SpotifyEmbed = forwardRef(function SpotifyEmbed({ uri, height = 80, onState, style }, ref) {
  const web = useRef(null);
  const html = useMemo(() => embedHtml(uri, height), [uri, height]);
  const run = (js) => web.current?.injectJavaScript(`try { ${js} } catch (e) {} true;`);

  useImperativeHandle(ref, () => ({
    play: () => run('window.ctrl && window.ctrl.play();'),
    pause: () => run('window.ctrl && window.ctrl.pause();'),
    resume: () => run('window.ctrl && window.ctrl.resume();'),
    seek: (ms) => run(`window.ctrl && window.ctrl.seek(${Math.max(0, Math.floor(ms / 1000))});`),
  }));

  return (
    <View style={[{ height }, styles.wrap, style]}>
      <WebView
        ref={web}
        source={{ html, baseUrl: BASE_URL }}
        originWhitelist={['https://*']}
        javaScriptEnabled
        mediaPlaybackRequiresUserAction={false}
        allowsInlineMediaPlayback
        setSupportMultipleWindows={false}
        scrollEnabled={false}
        style={styles.web}
        onMessage={(e) => {
          try {
            const msg = JSON.parse(e.nativeEvent.data);
            if (msg.type === 'ready') onState?.({ ready: true, isPaused: true, positionMs: 0, durationMs: 0 });
            if (msg.type === 'update')
              onState?.({ ready: true, isPaused: msg.isPaused, positionMs: msg.position, durationMs: msg.duration });
          } catch {
            // ignore malformed messages
          }
        }}
        // Keep the player in place; send any link the embed opens to Spotify / the browser.
        onShouldStartLoadWithRequest={(req) => {
          if (req.url.startsWith(BASE_URL) || req.url === 'about:blank' || !req.isTopFrame) return true;
          Linking.openURL(req.url).catch(() => {});
          return false;
        }}
        accessibilityLabel="Spotify player"
      />
    </View>
  );
});

function embedHtml(uri, height) {
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}</style>
</head><body>
<div id="embed"></div>
<script>
  function post(m){ window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
  window.onSpotifyIframeApiReady = function (IFrameAPI) {
    IFrameAPI.createController(document.getElementById('embed'), { uri: ${JSON.stringify(uri)}, width: '100%', height: ${Number(height)} }, function (c) {
      window.ctrl = c;
      c.addListener('ready', function () { post({ type: 'ready' }); });
      c.addListener('playback_update', function (e) {
        var d = e.data || {};
        post({ type: 'update', isPaused: !!d.isPaused, position: d.position || 0, duration: d.duration || 0 });
      });
    });
  };
</script>
<script src="https://open.spotify.com/embed/iframe-api/v1" async></script>
</body></html>`;
}

const styles = StyleSheet.create({
  wrap: { borderRadius: 12, overflow: 'hidden' },
  web: { backgroundColor: 'transparent' },
});
