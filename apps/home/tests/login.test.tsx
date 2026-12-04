import {expect, test} from 'bun:test';
import {renderToStaticMarkup} from 'react-dom/server';

import {LoginReason, loginReason} from '../app/(site)/login/reason';
import {SignIn} from '../app/(site)/login/sign-in';

test('the account page gets its own line', () => {
  expect(loginReason('https://matabar.online/account')).toBe(
    'Sign in to see your account.',
  );
  expect(loginReason('https://matabar.online/account/')).toBe(
    'Sign in to see your account.',
  );
});

test('any other return address gets the generic line, never its text', () => {
  const line = loginReason('https://matabar.online/x?q=%3Cb%3Ehi');
  expect(line).toBe('Sign in to continue.');
  expect(loginReason('https://matabar.online/')).toBe('Sign in to continue.');
});

test('an address that does not parse gets the generic line', () => {
  expect(loginReason('not a url')).toBe('Sign in to continue.');
});

test('the line is a status region, and absent without a return address', () => {
  expect(
    renderToStaticMarkup(
      <LoginReason returnTo="https://matabar.online/account" />,
    ),
  ).toContain('role="status"');
  expect(renderToStaticMarkup(<LoginReason returnTo={null} />)).toBe('');
});

test('the sign-in button renders without the redirect fallback at first', () => {
  const html = renderToStaticMarkup(
    <SignIn returnTo="https://matabar.online/account" />,
  );
  expect(html).toContain('Continue with Google');
  expect(html).not.toContain('Continue in this tab');
  expect(html).toContain('aria-live="polite"');
});
