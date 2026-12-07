import {ImageResponse} from 'next/og';

import {siteName} from '../lib/site';

export const alt = siteName;
export const size = {width: 1200, height: 630};
export const contentType = 'image/png';

// The plain title card shown in link previews: the site name in black on
// white. It uses the font bundled with next/og, so it needs no network or
// native module at runtime.
export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#ffffff',
        color: '#0a0a0a',
        fontSize: 96,
        fontWeight: 600,
      }}
    >
      {siteName}
    </div>,
    size,
  );
}
