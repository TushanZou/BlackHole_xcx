// Cocos 3.8.8 reads native window metrics three times per WeChat touch event.
// Cache the engine's cloned adapter, with no changes to the public wx object.
// https://github.com/cocos/cocos4/issues/117
function cacheCocosWeChatWindowInfo(adapter) {
  const query = adapter.getWindowInfo.bind(adapter);
  let snapshot;
  let expiresAt = 0;
  const invalidate = () => { snapshot = undefined; };
  if (typeof adapter.onWindowResize === 'function') adapter.onWindowResize(invalidate);
  if (typeof adapter.onShow === 'function') adapter.onShow(invalidate);
  adapter.getWindowInfo = () => {
    const now = Date.now();
    if (!snapshot || now >= expiresAt) {
      snapshot = query();
      // Also refresh on hosts that miss a resize or foreground notification.
      expiresAt = now + 1000;
    }
    return snapshot;
  };
}

// This adapter assignment follows Cocos's getWindowInfo fallback and runs before
// the screen and touch adapters are constructed. The minified identifier can vary.
const anchor = /\b([\w$]+)\.getSafeArea=function\(\)\{var [\w$]+=\1\.getWindowInfo\(\)/;
const marker = '(function cacheCocosWeChatWindowInfo(';

function matchesWindowAdapter(code) {
  return anchor.test(code);
}

function patchWindowAdapter(code) {
  if (code.includes(marker)) return code;
  if (!matchesWindowAdapter(code)) {
    throw new Error('Cocos 3.8.8 WeChat window adapter signature was not found');
  }
  return code.replace(anchor, (match, adapter) => `(${cacheCocosWeChatWindowInfo.toString()})(${adapter}),${match}`);
}

module.exports = { matchesWindowAdapter, patchWindowAdapter };
