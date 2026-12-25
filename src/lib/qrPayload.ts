// What actually goes into the modules of a QR code.
//
// The encoder underneath qr-code-styling takes one byte per character and keeps
// only the low eight bits of each, so "Łódź", "Şişli", Chinese text or an emoji
// came out of a scanner as different characters. Handing it the UTF-8 bytes, one
// per character, is what phones expect to read. Plain ASCII (every web address
// without accents) is unchanged, so codes made before draw exactly as they did.
//
// Only the renderers call this. Names, file names, saved designs and backups
// keep the text as it was typed.
export function qrText(data: string): string {
  // eslint-disable-next-line no-control-regex
  if (!/[^\x00-\x7f]/.test(data)) return data
  let out = ''
  for (const byte of new TextEncoder().encode(data)) out += String.fromCharCode(byte)
  return out
}

/** `config` ready to hand to a renderer. The same object when nothing changes. */
export function forRender<T extends { data: string }>(config: T): T {
  const data = qrText(config.data)
  return data === config.data ? config : { ...config, data }
}
