import {loginUrl, matabar} from '../../../lib/auth';
import {Alert} from '@/components/ui/alert';
import {Button} from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {Checkbox} from '@/components/ui/checkbox';
import {Field, FieldLabel} from '@/components/ui/field';
import Link from 'next/link';
import {redirect} from 'next/navigation';

import {documentMetadata} from '@/app/_components/document';
import {welcomePath} from '@/lib/account';
import {currentAccountView} from '@/lib/server';
import {H1} from '@/app/_components/typography';
import {NameField, nameError} from './name-field';
import {PhotoSection, photoError, photoSaved} from './photo-section';

export const metadata = {
  ...documentMetadata('/account', 'Account', 'Your matabar.online account.'),
  robots: {index: false},
};

const accountUrl = `https://${matabar.domain}/account`;

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{error?: string | string[]; saved?: string | string[]}>;
}) {
  const view = await currentAccountView();
  if (view.kind === 'signed-out') redirect(loginUrl(accountUrl, matabar));
  if (view.kind === 'deleted') redirect('/?deleted=1');
  if (view.kind === 'new') redirect(welcomePath(accountUrl));
  if (view.kind === 'deleting') return <FinishDeletion />;

  const {user, profile} = view;
  const query = await searchParams;
  const error = nameError(query.error);
  const saved = error === null && query.saved === 'name';
  const photoFailure = photoError(query.error);

  return (
    <main id="main" className="mx-auto flex max-w-2xl flex-col gap-6 p-4">
      <H1>Account</H1>

      <Card>
        <form
          method="post"
          action="/api/account/name"
          className="flex flex-col gap-6"
        >
          <CardContent>
            <NameField defaultValue={profile.displayName} error={error} />
          </CardContent>
          <CardFooter className="flex-col items-start gap-4">
            <Button type="submit">Save</Button>
            {saved ? <Alert role="status">Name saved.</Alert> : null}
          </CardFooter>
        </form>
      </Card>

      <PhotoSection
        profile={profile}
        error={photoFailure}
        saved={photoFailure === null ? photoSaved(query.saved) : null}
      />

      <Card>
        <CardHeader>
          <CardTitle>Email</CardTitle>
          <CardDescription>{user.email ?? '—'}</CardDescription>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sign out</CardTitle>
          <CardDescription>
            Signs you out in this browser and in every other browser where you
            are signed in. Other browsers stop showing your name and photo the
            next time they load a page.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <form method="post" action="/api/logout">
            <input type="hidden" name="return" value="/" />
            <Button type="submit">Sign out</Button>
          </form>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Delete account</CardTitle>
          <CardDescription>
            Erases your display name and photo first, then your sign-in record,
            which signs you out everywhere. The site erases your data at once,
            its own recovery copies expire within 7 days, and Google Cloud then
            removes it from its systems under its{' '}
            <Button variant="link" asChild>
              <a href="https://docs.cloud.google.com/security/deletion">
                deletion terms
              </a>
            </Button>{' '}
            (see the{' '}
            <Button variant="link" asChild>
              <Link href="/privacy">privacy notice</Link>
            </Button>
            ). This cannot be undone; signing in again later creates a new,
            empty account.
          </CardDescription>
        </CardHeader>
        <form
          method="post"
          action="/api/account/delete"
          className="flex flex-col gap-6"
        >
          <CardContent>
            <Field orientation="horizontal">
              <Checkbox
                id="confirm-delete"
                name="confirm"
                value="delete"
                required
              />
              <FieldLabel htmlFor="confirm-delete">
                I want to delete my account.
              </FieldLabel>
            </Field>
          </CardContent>
          <CardFooter>
            <Button type="submit" variant="destructive">
              Delete account
            </Button>
          </CardFooter>
        </form>
      </Card>
    </main>
  );
}

/**
 * A deletion that stopped part way and could not finish on this request
 * either: one button runs the remaining steps again.
 */
function FinishDeletion() {
  return (
    <main id="main" className="mx-auto flex max-w-2xl flex-col gap-6 p-4">
      <H1>Your account is being deleted</H1>
      <Card>
        <CardHeader>
          <CardDescription>
            Your display name and photo are already erased, but the deletion
            could not finish yet. It finishes by itself the next time you open a
            page of the site in this browser (other than the docs), or now with
            the button below.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <form method="post" action="/api/account/delete">
            <input type="hidden" name="confirm" value="delete" />
            <Button type="submit" variant="destructive">
              Finish deleting my account
            </Button>
          </form>
        </CardFooter>
      </Card>
    </main>
  );
}
