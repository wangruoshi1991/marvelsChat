const groupJoinQRCodePrefix = 'miaoxun://group-join/';
const groupJoinCodePattern = /^[A-Za-z0-9_-]{43}$/;

export function groupJoinQRCodePayload(code: string) {
  return `${groupJoinQRCodePrefix}${code}`;
}

export function parseGroupJoinQRCode(payload: string) {
  const value = payload.trim();
  if (!value.startsWith(groupJoinQRCodePrefix)) return null;
  const code = value.slice(groupJoinQRCodePrefix.length);
  return groupJoinCodePattern.test(code) ? code : null;
}
