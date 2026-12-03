mergeInto(LibraryManager.library, {
  BlackHoleReadRecord: function (key) {
    if (typeof wx === 'undefined' || typeof wx.getStorageSync !== 'function') return -1;
    try {
      var value = Number(wx.getStorageSync(UTF8ToString(key)));
      return isFinite(value) ? Math.min(2147483647, Math.max(0, Math.floor(value))) : 0;
    } catch (error) { return -1; }
  },
  BlackHoleMatchRecord: function (key, value) {
    if (typeof wx === 'undefined' || typeof wx.getStorageSync !== 'function') return -1;
    try {
      return wx.getStorageSync(UTF8ToString(key)) === UTF8ToString(value) ? 1 : 0;
    } catch (error) { return -1; }
  },
  BlackHoleWriteRecord: function (key, value) {
    if (typeof wx === 'undefined' || typeof wx.setStorageSync !== 'function') return 0;
    try {
      wx.setStorageSync(UTF8ToString(key), UTF8ToString(value));
      return 1;
    } catch (error) { return 0; }
  }
});
