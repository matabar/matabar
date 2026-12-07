'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ComponentProps,
  type ReactNode,
} from 'react';
import {flushSync} from 'react-dom';

import {Button} from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {Field, FieldDescription, FieldLabel} from '@/components/ui/field';
import {Input} from '@/components/ui/input';
import {Slider} from '@/components/ui/slider';

import {
  framingFields,
  initialView,
  MAX_INPUT_PIXELS,
  maxZoom,
  panView,
  toFraming,
  turnedSize,
  turnView,
  zoomOf,
  zoomView,
  type Framing,
  type View,
} from '@/lib/photos/framing';
import {
  MAX_UPLOAD_BYTES,
  sniffImage,
  UPLOAD_ACCEPT,
  UPLOAD_FIELD,
} from '@/lib/photos/upload';

/** The longest side of the copy the cropper draws, in pixels. */
const DISPLAY_MAX_SIDE = 2048;

/** The space around the frame, as a share of the canvas's side. */
const MARGIN = 0.08;

/** How far an arrow key moves the photo, in CSS pixels of the canvas. */
const KEY_STEP = 10;

/** How much + and - zoom by. */
const KEY_ZOOM = 1.1;

/** The photo the cropper holds while its dialog is open. */
interface Loaded {
  /** A copy at most {@link DISPLAY_MAX_SIDE} on its longest side. */
  bitmap: ImageBitmap;
}

const DIRECTIONS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** CSS pixels of the canvas per pixel of the photo, for a canvas `css` wide. */
const scaleOf = (view: View, css: number) =>
  (css * (1 - 2 * MARGIN)) / view.size;

/** Draws the photo behind the square frame and its round preview. */
function draw(canvas: HTMLCanvasElement, loaded: Loaded, view: View) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const side = Math.max(1, Math.round(canvas.clientWidth * dpr));
  if (canvas.width !== side || canvas.height !== side) {
    canvas.width = side;
    canvas.height = side;
  }
  const k = scaleOf(view, side);
  const turned = turnedSize(view.width, view.height, view.turns);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, side, side);
  // The turned photo's centre, placed so that the view's square fills the
  // frame; the photo is turned about its own centre.
  ctx.translate(
    side / 2 + (turned.width / 2 - view.x) * k,
    side / 2 + (turned.height / 2 - view.y) * k,
  );
  ctx.rotate((view.turns * Math.PI) / 2);
  ctx.scale(k, k);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    loaded.bitmap,
    -view.width / 2,
    -view.height / 2,
    view.width,
    view.height,
  );

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const margin = side * MARGIN;
  const frame = side - 2 * margin;
  const centre = side / 2;
  // Dark outside the square, lighter between the square and the circle.
  const outside = new Path2D();
  outside.rect(0, 0, side, side);
  outside.rect(margin, margin, frame, frame);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.fill(outside, 'evenodd');
  const corners = new Path2D();
  corners.rect(margin, margin, frame, frame);
  corners.arc(centre, centre, frame / 2, 0, 2 * Math.PI);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fill(corners, 'evenodd');
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2 * dpr;
  ctx.strokeRect(margin, margin, frame, frame);
  ctx.lineWidth = dpr;
  ctx.beginPath();
  ctx.arc(centre, centre, frame / 2, 0, 2 * Math.PI);
  ctx.stroke();
}

/**
 * True when the server takes `file` by its first bytes (JPEG, PNG or WebP),
 * the same check it runs; anything else is posted without framing, so the
 * person sees the server's message before framing it.
 */
async function isAccepted(file: File): Promise<boolean> {
  try {
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const kind = sniffImage(head);
    return kind !== null && kind !== 'heic';
  } catch {
    return false;
  }
}

/**
 * Reads `file` as the cropper's copy, after the EXIF orientation (asked for
 * explicitly, though it is the browser's default). Returns the photo's own
 * width and height, which the server checks, or null when the browser cannot
 * read it (the server then answers with its own message).
 */
async function load(
  file: File,
): Promise<{loaded: Loaded; width: number; height: number} | null> {
  if (typeof createImageBitmap !== 'function') return null;
  let full: ImageBitmap;
  try {
    full = await createImageBitmap(file, {imageOrientation: 'from-image'});
  } catch {
    return null;
  }
  const {width, height} = full;
  const scale = Math.min(1, DISPLAY_MAX_SIDE / Math.max(width, height));
  if (scale === 1) return {loaded: {bitmap: full}, width, height};
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(full, {
      resizeWidth: Math.max(1, Math.round(width * scale)),
      resizeHeight: Math.max(1, Math.round(height * scale)),
      resizeQuality: 'high',
    });
  } catch {
    // Drawing the whole photo is slower, but works.
    return {loaded: {bitmap: full}, width, height};
  }
  full.close();
  return {loaded: {bitmap}, width, height};
}

/** The point of the turned photo under a point of the canvas. */
function photoPoint(
  canvas: HTMLCanvasElement,
  view: View,
  clientX: number,
  clientY: number,
) {
  const box = canvas.getBoundingClientRect();
  const k = scaleOf(view, box.width);
  return {
    x: view.x + (clientX - box.left - box.width / 2) / k,
    y: view.y + (clientY - box.top - box.height / 2) / k,
  };
}

/**
 * The cropper dialog's content: the canvas, the zoom slider, the turn buttons
 * and the footer. It sits inside a `Dialog` (the form's, or a test's).
 */
export function CropperBody({
  setCanvas,
  view,
  largest,
  announcement,
  handlers,
  onZoom,
  onTurn,
  onCancel,
  onSave,
}: {
  setCanvas: (canvas: HTMLCanvasElement | null) => void;
  view: View | null;
  largest: number;
  announcement: string;
  handlers: Pick<
    ComponentProps<'canvas'>,
    | 'onPointerDown'
    | 'onPointerMove'
    | 'onPointerUp'
    | 'onPointerCancel'
    | 'onKeyDown'
  >;
  onZoom: (value: number) => void;
  onTurn: (direction: 1 | -1) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  // The slider needs a range even when there is nothing to zoom (it is then
  // disabled); its step is a hundredth of the range.
  const span = Math.max(largest - 1, 0.01);
  const zoom = view ? zoomOf(view) : 1;
  const [field, setField] = useState<HTMLElement | null>(null);
  // The stock Slider cannot name its thumb or give it a text value, so they are
  // set on the thumb (role="slider") itself.
  useEffect(() => {
    const thumb = field?.querySelector('[role="slider"]');
    thumb?.setAttribute('aria-labelledby', 'photo-zoom-label');
    thumb?.setAttribute('aria-valuetext', `${Math.round(zoom * 100)}%`);
  }, [field, zoom]);
  // A stable ref callback, so React does not detach and re-attach it on every
  // render. Pinching needs the browser's own touch handling off.
  const canvasRef = useCallback(
    (node: HTMLCanvasElement | null) => {
      if (node) node.style.touchAction = 'none';
      setCanvas(node);
    },
    [setCanvas],
  );
  return (
    <>
      <DialogHeader>
        <DialogTitle>Frame your photo</DialogTitle>
        <DialogDescription>
          The square is saved; the circle shows how it looks round. Drag, pinch
          or scroll to move and zoom, or use the arrow keys and + and −.
        </DialogDescription>
      </DialogHeader>
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="application"
        aria-label="Photo in the frame"
        {...handlers}
        className="aspect-square w-full"
      />
      <Field ref={setField}>
        <FieldLabel id="photo-zoom-label">Zoom</FieldLabel>
        <Slider
          min={1}
          max={1 + span}
          step={span / 100}
          value={[zoom]}
          disabled={largest <= 1}
          onValueChange={([value]) => {
            if (value !== undefined) onZoom(value);
          }}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => onTurn(-1)}>
          Rotate left
        </Button>
        <Button type="button" variant="outline" onClick={() => onTurn(1)}>
          Rotate right
        </Button>
      </div>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" onClick={onSave}>
          Save photo
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * The account page's upload form. Without JavaScript it is a plain multipart
 * form and the server uses the centre square. With it, **Upload photo** first
 * opens a dialog (shadcn `Dialog`) that draws the photo on a canvas behind a
 * square frame with a round preview, where it can be turned in quarter turns,
 * moved (drag, arrow keys) and zoomed (pinch, wheel, the shadcn `Slider`, + and
 * -). **Save photo** posts the original file with the turn, the square and the
 * measured width and height (lib/photos/framing.ts); Escape or **Cancel** closes it and the
 * focus goes back to **Upload photo**. A file the server would refuse (over
 * 10 MiB, not a JPEG, PNG or WebP by its first bytes, over 25 megapixels, or
 * unreadable here) is posted without framing, so its message comes first.
 * Choosing another file while the photo is read or framed drops it: the
 * framing is only ever posted with the file it was made on. No `blob:`
 * address is made, so the site's `img-src` stays as it is.
 */
export function PhotoUploadForm({hint}: {hint: ReactNode}) {
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  /** The cropper's canvas, set only while the dialog is open. */
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  /** True while the cropper dialog is open; the ref is for event handlers. */
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  const loadedRef = useRef<Loaded | null>(null);
  const viewRef = useRef<View | null>(null);
  const pointers = useRef(new Map<number, {x: number; y: number}>());
  /** True while a photo is being read: another press of the button waits. */
  const loadingRef = useRef(false);
  /** The file the cropper read; a framing belongs to it alone. */
  const fileRef = useRef<File | null>(null);

  /** The file the input holds now, or null. */
  const chosenFile = () => inputRef.current?.files?.[0] ?? null;
  const [view, setView] = useState<View | null>(null);
  const [framing, setFraming] = useState<Framing | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const update = useCallback((next: View) => {
    viewRef.current = next;
    setView(next);
  }, []);

  useEffect(() => {
    const loaded = loadedRef.current;
    if (canvas && loaded && view) draw(canvas, loaded, view);
  }, [canvas, view]);

  // The wheel zooms about the pointer; React's wheel handler is passive and
  // cannot stop the page from scrolling, so this one is added by hand.
  useEffect(() => {
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      const current = viewRef.current;
      if (!current) return;
      event.preventDefault();
      const at = photoPoint(canvas, current, event.clientX, event.clientY);
      update(
        zoomView(
          current,
          zoomOf(current) * Math.exp(-event.deltaY * 0.002),
          at.x,
          at.y,
        ),
      );
    };
    canvas.addEventListener('wheel', onWheel, {passive: false});
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [canvas, update]);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    if (framing !== null) return;
    const file = inputRef.current?.files?.[0];
    // Too big for the server anyway: its message says so.
    if (!file || file.size > MAX_UPLOAD_BYTES) return;
    event.preventDefault();
    if (loadingRef.current || openRef.current) return;
    loadingRef.current = true;
    fileRef.current = file;
    let result: Awaited<ReturnType<typeof load>>;
    try {
      result = (await isAccepted(file)) ? await load(file) : null;
    } finally {
      loadingRef.current = false;
    }
    // Over the server's pixel limit: its message, not a framing, comes first.
    if (result && result.width * result.height > MAX_INPUT_PIXELS) {
      result.loaded.bitmap.close();
      result = null;
    }
    // Another file was chosen while this one was read: start again on a
    // fresh press, rather than frame one file and post another.
    if (chosenFile() !== file) {
      result?.loaded.bitmap.close();
      fileRef.current = null;
      return;
    }
    if (!result) {
      formRef.current?.submit();
      return;
    }
    loadedRef.current?.bitmap.close();
    loadedRef.current = result.loaded;
    update(initialView(result.width, result.height));
    setAnnouncement('');
    openRef.current = true;
    setOpen(true);
  };

  /** Closes the dialog and lets go of the photo it held. */
  const close = () => {
    openRef.current = false;
    setOpen(false);
    loadedRef.current?.bitmap.close();
    loadedRef.current = null;
    viewRef.current = null;
    pointers.current.clear();
    setView(null);
  };

  const turn = (direction: 1 | -1) => {
    const current = viewRef.current;
    if (!current) return;
    const next = turnView(current, direction);
    update(next);
    setAnnouncement(
      `Photo turned ${direction === 1 ? 'right' : 'left'}; now ${next.turns * 90} degrees.`,
    );
  };

  const save = () => {
    const current = viewRef.current;
    if (!current) return;
    if (chosenFile() !== fileRef.current) {
      close();
      return;
    }
    flushSync(() => setFraming(toFraming(current)));
    close();
    formRef.current?.submit();
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const current = viewRef.current;
    const before = pointers.current.get(event.pointerId);
    if (!current || !before) return;
    const k = scaleOf(current, event.currentTarget.clientWidth);
    const others = [...pointers.current].filter(
      ([id]) => id !== event.pointerId,
    );
    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    const other = others[0]?.[1];
    if (!other) {
      // Dragging moves the photo, so the square moves the other way.
      update(
        panView(
          current,
          -(event.clientX - before.x) / k,
          -(event.clientY - before.y) / k,
        ),
      );
      return;
    }
    // Pinch: zoom by the change in distance about the fingers' midpoint.
    const distance = (a: {x: number; y: number}, b: {x: number; y: number}) =>
      Math.hypot(a.x - b.x, a.y - b.y);
    const was = distance(before, other);
    if (was === 0) return;
    const now = distance({x: event.clientX, y: event.clientY}, other);
    const mid = photoPoint(
      event.currentTarget,
      current,
      (event.clientX + other.x) / 2,
      (event.clientY + other.y) / 2,
    );
    update(zoomView(current, (zoomOf(current) * now) / was, mid.x, mid.y));
  };

  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(event.pointerId);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    const current = viewRef.current;
    if (!current) return;
    const direction = DIRECTIONS[event.key];
    if (direction) {
      event.preventDefault();
      const step = KEY_STEP / scaleOf(current, event.currentTarget.clientWidth);
      update(panView(current, -direction[0] * step, -direction[1] * step));
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      update(zoomView(current, zoomOf(current) * KEY_ZOOM));
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      update(zoomView(current, zoomOf(current) / KEY_ZOOM));
    }
  };

  const largest = view ? maxZoom(view) : 1;

  return (
    <>
      <form
        ref={formRef}
        method="post"
        action="/api/account/photo"
        encType="multipart/form-data"
        className="flex flex-col gap-4"
        onSubmit={onSubmit}
      >
        <Field>
          <FieldLabel htmlFor="photo-file">Upload a photo</FieldLabel>
          <FieldDescription id="photo-file-hint">{hint}</FieldDescription>
          <Input
            ref={inputRef}
            id="photo-file"
            name={UPLOAD_FIELD}
            type="file"
            accept={UPLOAD_ACCEPT}
            required
            aria-describedby="photo-file-hint"
            onChange={() => {
              setFraming(null);
              fileRef.current = null;
              if (openRef.current) close();
            }}
          />
        </Field>
        {framing !== null
          ? Object.entries(framingFields(framing)).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))
          : null}
        <Button ref={buttonRef} type="submit" className="self-start">
          Upload photo
        </Button>
      </form>
      <Dialog
        open={open}
        onOpenChange={next => {
          if (!next) close();
        }}
      >
        <DialogContent
          showCloseButton={false}
          onCloseAutoFocus={event => {
            event.preventDefault();
            buttonRef.current?.focus();
          }}
        >
          <CropperBody
            setCanvas={setCanvas}
            view={view}
            largest={largest}
            announcement={announcement}
            handlers={{
              onPointerDown,
              onPointerMove,
              onPointerUp,
              onPointerCancel: onPointerUp,
              onKeyDown,
            }}
            onZoom={value => {
              const current = viewRef.current;
              if (current) update(zoomView(current, value));
            }}
            onTurn={turn}
            onCancel={close}
            onSave={save}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
