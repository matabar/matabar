import {ImageResponse} from 'next/og';

import {siteName} from '../lib/site';

export const alt = siteName;
export const size = {width: 1200, height: 630};
export const contentType = 'image/png';

// The terminal title card shown in link previews. It uses the font bundled
// with next/og, so it needs no network or native module at runtime.
export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#0b0f0c',
        color: '#40d97a',
        fontSize: 96,
        fontWeight: 700,
      }}
    >
      {`> ${siteName}_`}
    </div>,
    size,
  );
}
