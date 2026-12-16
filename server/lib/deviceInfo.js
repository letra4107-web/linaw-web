const crypto = require('node:crypto');
function sessionHash(token) { return crypto.createHash('sha256').update(String(token)).digest('hex'); }
function deviceInfo(userAgent = '', platform = 'web') {
  const ua = String(userAgent);
  const os = /Windows NT 10/i.test(ua) ? 'Windows 10' : /Android ([\d.]+)/i.exec(ua)?.[1] ? `Android ${RegExp.$1}` : /iPhone OS ([\d_]+)/i.exec(ua)?.[1] ? `iOS ${RegExp.$1.replaceAll('_','.')}` : /Mac OS X ([\d_]+)/i.exec(ua)?.[1] ? `macOS ${RegExp.$1.replaceAll('_','.')}` : /Linux/i.test(ua) ? 'Linux' : 'Unknown OS';
  const browser = /Edg\//i.test(ua) ? 'Edge' : /Chrome\//i.test(ua) ? 'Chrome' : /Firefox\//i.test(ua) ? 'Firefox' : /Safari\//i.test(ua) ? 'Safari' : /FBAN|FBAV/i.test(ua) ? 'Facebook app' : 'Unknown browser';
  const deviceType = /iPad|Tablet/i.test(ua) ? 'Tablet' : /iPhone/i.test(ua) ? 'iPhone' : /Android/i.test(ua) ? 'Android phone' : /Windows|Macintosh|Linux/i.test(ua) ? 'Windows PC' : 'Unknown';
  const deviceName = /Android/i.test(ua) ? (/(?:Android[^;]*;\s*)([^;)]+?)(?:\s+Build|;|\))/i.exec(ua)?.[1] || 'Android phone') : /iPhone/i.test(ua) ? 'iPhone' : /iPad/i.test(ua) ? 'iPad' : deviceType;
  return { deviceType, deviceName: deviceName.trim(), browser, os, platform: platform === 'ios' ? 'ios_app' : platform === 'mobile' ? 'android_app' : 'web' };
}
module.exports = { sessionHash, deviceInfo };
