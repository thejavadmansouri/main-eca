import { parametricPartSchema, type ParametricAssemblySpec } from '@warehouse-os/wood-engine';
import { validProfile, type XY } from './profile-solid';

export type Attachment = {
  op: 'through' | 'pocket' | 'relief';
  x: 'left' | 'center' | 'right';
  y: 'top' | 'center' | 'bottom';
  gap: number;
  depth: number;
  width: number;
  height: number;
  // Normalized coordinates relative to the lower left of the source profile.
  points: XY[];
};

export function positionProfile(a: Attachment, width: number, height: number) {
  if (
    ![width, height, a.width, a.height, a.gap].every((n) => Number.isFinite(n) && n > 0) ||
    a.width + 2 * a.gap > width ||
    a.height + 2 * a.gap > height
  )
    throw Error('شکل جا نمی‌شود. اندازهٔ شکل یا فاصله از لبه را کم کن.');
  if (!validProfile(a.points) || a.points.some((p) => p.xMm < 0 || p.yMm < 0 || p.xMm > 1 || p.yMm > 1))
    throw Error('شکل باید بسته باشد و خط‌هایش همدیگر را قطع نکنند.');
  const x = a.x === 'left' ? a.gap : a.x === 'right' ? width - a.width - a.gap : (width - a.width) / 2;
  const y =
    a.y === 'bottom' ? a.gap : a.y === 'top' ? height - a.height - a.gap : (height - a.height) / 2;
  const local = a.points.map((p) => ({ xMm: p.xMm * a.width, yMm: p.yMm * a.height }));
  return { x, y, local, vertices: local.map((p) => ({ xMm: x + p.xMm, yMm: y + p.yMm })) };
}

// Use a stable host ID. Coordinates in the spec are centre based, face operations use lower left.
export function attachFront(
  body: ParametricAssemblySpec,
  t: number,
  a?: Attachment,
): ParametricAssemblySpec {
  const { lengthMm: w, heightMm: h, depthMm: d } = body.overallDimsMm;
  if (body.parts.some((p) => p.partId === 'guide-front')) throw Error('این بدنه از قبل نما دارد.');
  const placed = a && positionProfile(a, w, h);
  if (
    a &&
    a.op !== 'through' &&
    (!(a.depth > 0) || !Number.isFinite(a.depth) || (a.op === 'pocket' && a.depth >= t))
  )
    throw Error('عمق باید مثبت باشد و عمق فرورفتگی باید از ضخامت نما کمتر باشد.');
  const material = { materialId: body.materialId, materialType: body.materialType };
  const cut = a && placed && a.op !== 'relief';
  const front = parametricPartSchema.parse({
    partId: 'guide-front',
    partKey: 'guide-front',
    label: 'نمای جلو',
    semanticRole: 'CUSTOM',
    ...material,
    dimsMm: { widthMm: w, heightMm: h, thicknessMm: t },
    localTransformMm: { xMm: 0, yMm: h / 2, zMm: d / 2 + t / 2 },
    ...(cut
      ? {
          requiresCnc: true,
          faces: {
            FRONT: {
              faceId: 'guide-front-face',
              surface: {
                faceFeatures: [
                  {
                    id: 'guide-profile',
                    kind: 'CUSTOM_POLYGON',
                    face: 'FRONT',
                    vertices: placed.vertices,
                    through: a.op === 'through',
                    ...(a.op === 'pocket' ? { depthMm: a.depth } : {}),
                  },
                ],
              },
            },
          },
        }
      : {}),
    metadata: { host: 'part-top', anchor: 'FRONT', attachment: a },
  });
  const parts = [...body.parts, front];
  const joints = [...body.joints];
  const join = (id: string, target: string) =>
    joints.push({
      jointId: 'mount-' + id,
      partAId: id,
      edgeOrFaceA: 'BACK',
      partBId: target,
      edgeOrFaceB: 'FRONT',
      kind: 'BUTT_NO_DEDUCT',
      deductFrom: 'NEITHER',
      clearanceMm: 0,
    });
  join(front.partId, 'part-top');
  if (a?.op === 'relief' && placed) {
    parts.push(
      parametricPartSchema.parse({
        partId: 'guide-relief',
        partKey: 'guide-relief',
        label: 'قطعهٔ برجسته',
        semanticRole: 'CUSTOM',
        ...material,
        requiresCnc: true,
        dimsMm: { widthMm: a.width, heightMm: a.height, thicknessMm: a.depth },
        localTransformMm: {
          xMm: placed.x + a.width / 2 - w / 2,
          yMm: placed.y + a.height / 2,
          zMm: d / 2 + t + a.depth / 2,
        },
        metadata: { host: front.partId, reliefContourMm: placed.local },
      }),
    );
    join('guide-relief', front.partId);
  }
  return { ...body, parts, joints };
}
