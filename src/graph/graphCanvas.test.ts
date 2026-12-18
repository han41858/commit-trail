import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { drawGraphCanvas } from './graphCanvas';
import { graphFrame } from './graphView';
import { graphColors } from './graphColors';

function renderer(t: TestContext) {
  const original = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () =>
    ({
      getPropertyValue: (name: string) => name,
    }) as unknown as CSSStyleDeclaration;
  t.after(() => {
    globalThis.getComputedStyle = original;
  });
  const clips: { x: number; width: number }[] = [];
  const badgeTexts = new Map<string, string>();
  const strokes: Path2D[] = [];
  const context = new Proxy(
    {
      fillStyle: '',
      stroke: (path?: Path2D) => {
        if (path) strokes.push(path);
      },
      fillText(text: string) {
        badgeTexts.set(text, this.fillStyle);
      },
      measureText: (text: string) => ({ width: [...text].length * 6 }),
      rect: (x: number, _y: number, width: number) => clips.push({ x, width }),
    },
    { get: (target, key) => Reflect.get(target, key) ?? (() => {}) },
  ) as unknown as CanvasRenderingContext2D;
  const name = 'feature/a-long-branch-name-next-to-commit-messages';
  return {
    clips,
    draw: (
      width: number,
      maxLane: number,
      top = 100,
      names = [name],
      defaultBranch?: string,
      edges: Parameters<typeof drawGraphCanvas>[2]['edges'] = [],
      left = 0,
    ) => {
      strokes.length = 0;
      badgeTexts.clear();
      const frame = graphFrame(width, maxLane, width <= 800);
      const result = drawGraphCanvas(
        context,
        { scrollLeft: left } as HTMLElement,
        {
          ...frame,
          dpr: 1,
          view: { top, width, height: 600 },
          padding: 80,
          ordered: [],
          positions: new Map(),
          dates: [],
          edges,
          tones: graphColors(
            [],
            names.map((name) => ({ name, commit: { sha: 'shared' } })),
            'main',
            undefined,
            defaultBranch,
          ),
          tracks: names.map((name) => ({
            name,
            lane: maxLane,
            points: [
              { x: 48, y: 200 },
              { x: 48 + maxLane * frame.spacing, y: 1200 },
            ],
          })),
          selected: '',
          theme: 'light',
          narrow: width <= 800,
          badgeHeight: 18,
          badgeGap: 2,
          displayNames: new Map(names.map((name) => [name, name])),
        },
        () => 1,
        false,
      );
      return {
        frame,
        badges: result.badges,
        badgeTexts,
        strokes: [...strokes],
      };
    },
  };
}

test('branch badge painting and hit areas stay out of the commit message column', (t) => {
  const render = renderer(t);
  for (const width of [96, 180, 390, 844, 1280]) {
    const maxLane = width < 180 ? 0 : width < 390 ? 1 : 2;
    const initial = render.draw(width, maxLane);
    assert(initial.frame.showMessages);
    assert.equal(initial.badges.length, 1);
    for (const top of [100, 104, 300, 600]) {
      const { frame, badges } = render.draw(width, maxLane, top);
      assert.equal(badges.length, 1);
      assert.equal(badges[0].text, initial.badges[0].text);
      assert.equal(badges[0].width, initial.badges[0].width);
      assert(badges[0].x + badges[0].width <= frame.messageX);
      const clip = render.clips.at(-1)!;
      assert(clip.x + clip.width <= frame.messageX);
    }
  }
});

test('long Korean branch labels and painted hit bounds stay inside a narrow column', (t) => {
  const name = '기능/아주긴브랜치이름을좁은열에서표시하는경우입니다';
  const { frame, badges } = renderer(t).draw(180, 0, 100, [name]);
  assert.equal(badges.length, 1);
  assert.equal(badges[0].name, name);
  assert.match(badges[0].text, /…$/);
  assert(badges[0].x + badges[0].width <= frame.messageX);
});

test('badges can use the full graph column when commit messages are hidden', (t) => {
  const render = renderer(t);
  const { frame, badges } = render.draw(180, 20);
  assert.equal(frame.showMessages, false);
  assert.equal(badges.length, 1);
  assert(badges[0].x + badges[0].width > 90);
  assert(badges[0].x + badges[0].width <= 180);
});

test('each badge at a shared head is painted using its own branch color', (t) => {
  const names = ['main', 'dev'];
  const { badges, badgeTexts } = renderer(t).draw(844, 0, 100, names, 'dev');
  assert.deepEqual(
    badges.map(({ name }) => name),
    names,
  );
  assert.equal(badgeTexts.get('main'), '--graph-0');
  assert.equal(badgeTexts.get('dev'), '--graph-2');
});

function dateDrawing(t: TestContext, width: number, left = 0, maxLane = 0) {
  const original = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () =>
    ({ getPropertyValue: () => '#9aa9bd' }) as unknown as CSSStyleDeclaration;
  t.after(() => {
    globalThis.getComputedStyle = original;
  });
  const texts: {
    label: string;
    x: number;
    y: number;
    maxWidth: number;
    font: string;
    alpha: number;
    align: string;
  }[] = [];
  const boxes: { x: number; y: number; width: number; height: number }[] = [];
  const lines: { alpha: number; from: number; to: number }[] = [];
  const states: Record<string, unknown>[] = [];
  let from = 0,
    to = 0;
  const context = new Proxy(
    {
      measureText: (text: string) => ({ width: [...text].length * 9.5 }),
      fillText: (label: string, x: number, y: number, maxWidth: number) =>
        texts.push({
          label,
          x,
          y,
          maxWidth,
          font: context.font,
          alpha: context.globalAlpha,
          align: context.textAlign,
        }),
      fillRect: (x: number, y: number, width: number, height: number) =>
        boxes.push({ x, y, width, height }),
      moveTo: (x: number) => {
        from = x;
      },
      lineTo: (x: number) => {
        to = x;
      },
      stroke: () => lines.push({ alpha: context.globalAlpha, from, to }),
      save: () =>
        states.push({
          font: context.font,
          globalAlpha: context.globalAlpha,
          textAlign: context.textAlign,
          textBaseline: context.textBaseline,
        }),
      restore: () => Object.assign(context, states.pop()),
    },
    { get: (target, key) => Reflect.get(target, key) ?? (() => {}) },
  ) as unknown as CanvasRenderingContext2D;
  const dates = [
    {
      sha: 'month',
      kind: 'month' as const,
      label: new Intl.DateTimeFormat('en-GB', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }).format(new Date(2026, 10, 3)),
    },
    { sha: 'fourth', kind: 'day' as const, label: '4' },
    { sha: 'fifth', kind: 'day' as const, label: '5' },
  ];
  const frame = graphFrame(width, maxLane, width <= 800);
  drawGraphCanvas(
    context,
    { scrollLeft: left } as HTMLElement,
    {
      ...frame,
      dpr: 1,
      view: { top: 100, width, height: 600 },
      padding: 80,
      ordered: [],
      positions: new Map(
        dates.map((date, index) => [date.sha, { x: 48, y: 200 + index * 31 }]),
      ),
      dates,
      edges: [],
      tones: graphColors([], [], 'main'),
      tracks: [],
      selected: '',
      theme: 'dark',
      narrow: true,
      badgeHeight: 18,
      badgeGap: 2,
      displayNames: new Map(),
    },
    () => 1,
    false,
  );
  return { dates, texts, boxes, lines, frame };
}

test('date separators keep monthly emphasis and distinct labels on adjacent 31px rows', (t) => {
  const { dates, texts, boxes, lines } = dateDrawing(t, 390);
  assert.deepEqual(
    texts.map((text) => text.label),
    dates.map((date) => date.label),
  );
  assert.equal(texts[0].font, '11px system-ui');
  assert.equal(texts[1].font, '10px system-ui');
  assert(texts[0].alpha > texts[1].alpha);
  assert(lines[0].alpha > lines[1].alpha);
  assert(lines.every((line) => line.from === 0 && line.to === 390));
  for (let index = 1; index < boxes.length; index++)
    assert(boxes[index - 1].y + boxes[index - 1].height <= boxes[index].y);
});

test('full Locale labels and their backgrounds fit narrow and fractional Split view columns', (t) => {
  for (const width of [390, 96, 24, 390 / 32]) {
    for (const left of [0, width / 4]) {
      const { dates, texts, boxes, lines } = dateDrawing(t, width, left);
      assert.equal(texts.length, dates.length);
      for (const [index, text] of texts.entries()) {
        assert.equal(text.label, dates[index].label);
        assert.equal(text.align, 'left');
        assert(text.maxWidth > 0);
        assert(text.x >= left && text.x + text.maxWidth <= left + width);
        assert(boxes[index].x >= left);
        assert(boxes[index].x + boxes[index].width <= left + width);
      }
      assert(
        lines.every((line) => line.from === left && line.to === left + width),
      );
    }
  }
});

test('left date labels and backgrounds stay outside commit messages while lines span the viewport', (t) => {
  for (const width of [96, 180, 390, 844, 1280]) {
    for (const left of [0, 37.5]) {
      for (const maxLane of [0, 20]) {
        const { dates, texts, boxes, lines, frame } = dateDrawing(
          t,
          width,
          left,
          maxLane,
        );
        assert.equal(texts.length, dates.length);
        for (const [index, text] of texts.entries()) {
          assert.equal(text.align, 'left');
          assert(text.x >= left && text.x - left <= 16);
          const right = text.x + text.maxWidth,
            backgroundRight = boxes[index].x + boxes[index].width;
          assert(right <= left + width && backgroundRight <= left + width);
          if (frame.showMessages) {
            assert(right < frame.messageX);
            assert(backgroundRight < frame.messageX);
          }
        }
        assert(
          lines.every((line) => line.from === left && line.to === left + width),
        );
      }
    }
  }
  const scrolled = dateDrawing(t, 390, 170);
  assert.equal(scrolled.texts.length, 0);
  assert.equal(scrolled.boxes.length, 0);
  assert.equal(scrolled.lines.length, scrolled.dates.length);
});

test('only paths crossing the drawing window are stroked, even with both endpoints outside', (t) => {
  const { draw } = renderer(t);
  const edge = (
    id: string,
    x: number,
    y: number,
    endX: number,
    endY: number,
  ) => ({
    id,
    from: { x, y },
    to: { x: endX, y: endY },
    primary: true,
    dashed: false,
    path: { id } as unknown as Path2D,
  });
  const cross = edge('cross', 0, 0, 500, 1000),
    reverse = edge('reverse', 500, 1000, 0, 0),
    boundary = edge('stroke on the left boundary', 99, 110, 99, 690),
    edges = [
      edge('above', 150, 70, 150, 95),
      edge('below', 150, 710, 150, 735),
      edge('off to the right', 450, 120, 450, 690),
      edge('overlapping box only', 0, 690, 500, 1800),
      cross,
      reverse,
      boundary,
    ];
  for (const width of [195, 390, 844]) {
    const { strokes } = draw(width, 0, 100, [], undefined, edges, 100);
    assert.deepEqual(
      strokes,
      width < 450
        ? [cross.path, reverse.path, boundary.path]
        : [edges[2].path, cross.path, reverse.path, boundary.path],
    );
  }
});
