import type { EdgeCode } from '../../validation/geometry-validation.js';
import type { DfmIssue } from '../../validation/dfm.js';
import type {
  ColumnChainSpec,
  StaveEdgeMiter,
  StaveJointToPrev,
} from './column-schema.js';
import type { SolvedStaveDimension } from './dimension-solver.js';

export type BevelOrientation = 'OUTER' | 'RE_ENTRANT';

export interface SolvedStaveJoint {
  staveId: string;
  index: number;
  leftBevelDeg: number;
  rightBevelDeg: number;
  topBevelDeg: number;
  bottomBevelDeg: number;
  leftBevelOrientation: BevelOrientation;
  rightBevelOrientation: BevelOrientation;
  bevelOrientation: BevelOrientation;
  leftSetbackMm: number;
  rightSetbackMm: number;
  leftInteriorAngleDeg: number | null;
  rightInteriorAngleDeg: number | null;
  edgeBevelsDeg: Partial<Record<EdgeCode, number>>;
}

export interface JointSolveSuccess {
  status: 'OK' | 'WARNING';
  issues: DfmIssue[];
  joints: SolvedStaveJoint[];
}

export interface JointSolveBlocked {
  status: 'BLOCKED';
  issues: DfmIssue[];
  joints: [];
}

export type JointSolveResult = JointSolveSuccess | JointSolveBlocked;

const round4 = (v: number): number => Math.round((v + Number.EPSILON) * 10000) / 10000;

function resolveFreeEdgeBevel(edge?: StaveEdgeMiter): number {
  if (!edge || edge.kind === 'NONE') return 0;
  if (edge.kind === 'MITER_45') return 45;
  return edge.angleDeg;
}

function resolveJointEdge(
  joint: StaveJointToPrev | undefined,
  freeEdge: StaveEdgeMiter | undefined,
  staveId: string,
  sideLabel: 'left' | 'right',
  issues: DfmIssue[],
): {
  bevelDeg: number;
  orientation: BevelOrientation;
  interiorAngleDeg: number | null;
  blocked: boolean;
} {
  if (joint && joint.kind === 'MITER') {
    const interiorAngleDeg = 180 - joint.angleDeg;
    if (interiorAngleDeg < 15 || interiorAngleDeg > 345) {
      issues.push({
        code: 'MITER_ANGLE_INFEASIBLE',
        severity: 'BLOCKED',
        message: `Stave "${staveId}" ${sideLabel} miter interior angle (${round4(interiorAngleDeg)}°) violates physical bevel limits (15°–345°).`,
        anchor: { partId: staveId, field: sideLabel === 'left' ? 'jointToPrev' : 'miterEdges' },
      });
      return {
        bevelDeg: round4(Math.abs(joint.angleDeg) / 2),
        orientation: joint.angleDeg < 0 ? 'RE_ENTRANT' : 'OUTER',
        interiorAngleDeg: round4(interiorAngleDeg),
        blocked: true,
      };
    }

    if (interiorAngleDeg < 30 || interiorAngleDeg > 330) {
      issues.push({
        code: 'MITER_ANGLE_INFEASIBLE',
        severity: 'WARNING',
        message: `Stave "${staveId}" ${sideLabel} miter interior angle (${round4(interiorAngleDeg)}°) requires an extreme bevel.`,
        anchor: { partId: staveId, field: sideLabel === 'left' ? 'jointToPrev' : 'miterEdges' },
      });
    }

    const orientation: BevelOrientation = joint.angleDeg < 0 ? 'RE_ENTRANT' : 'OUTER';
    let bevelDeg = Math.abs(joint.angleDeg) / 2;
    if (Math.abs(joint.angleDeg) <= 1e-6) {
      const explicit = resolveFreeEdgeBevel(freeEdge);
      bevelDeg = explicit > 0 ? explicit : 45;
    }

    if (bevelDeg > 82.5) {
      issues.push({
        code: 'MITER_ANGLE_INFEASIBLE',
        severity: 'BLOCKED',
        message: `Stave "${staveId}" ${sideLabel} bevel (${round4(bevelDeg)}°) exceeds 82.5° physical blade tilt limit.`,
        anchor: { partId: staveId, field: 'miterEdges' },
      });
      return {
        bevelDeg: round4(bevelDeg),
        orientation,
        interiorAngleDeg: round4(interiorAngleDeg),
        blocked: true,
      };
    }

    return {
      bevelDeg: round4(bevelDeg),
      orientation,
      interiorAngleDeg: round4(interiorAngleDeg),
      blocked: false,
    };
  }

  if (joint && joint.kind === 'BUTT') {
    const interiorAngleDeg = 180 - joint.angleDeg;
    if (interiorAngleDeg < 15 || interiorAngleDeg > 345) {
      issues.push({
        code: 'MITER_ANGLE_INFEASIBLE',
        severity: 'BLOCKED',
        message: `Stave "${staveId}" ${sideLabel} butt joint interior angle (${round4(interiorAngleDeg)}°) violates physical limits (15°–345°).`,
        anchor: { partId: staveId, field: 'jointToPrev' },
      });
      return {
        bevelDeg: 0,
        orientation: joint.angleDeg < 0 ? 'RE_ENTRANT' : 'OUTER',
        interiorAngleDeg: round4(interiorAngleDeg),
        blocked: true,
      };
    }
    return {
      bevelDeg: 0,
      orientation: joint.angleDeg < 0 ? 'RE_ENTRANT' : 'OUTER',
      interiorAngleDeg: round4(interiorAngleDeg),
      blocked: false,
    };
  }

  const freeBevel = resolveFreeEdgeBevel(freeEdge);
  if (freeBevel > 82.5) {
    issues.push({
      code: 'MITER_ANGLE_INFEASIBLE',
      severity: 'BLOCKED',
      message: `Stave "${staveId}" ${sideLabel} free bevel (${round4(freeBevel)}°) exceeds 82.5° physical limit.`,
      anchor: { partId: staveId, field: 'miterEdges' },
    });
    return {
      bevelDeg: round4(freeBevel),
      orientation: 'OUTER',
      interiorAngleDeg: null,
      blocked: true,
    };
  }

  return {
    bevelDeg: round4(freeBevel),
    orientation: 'OUTER',
    interiorAngleDeg: null,
    blocked: false,
  };
}

export function solveColumnJoints(
  spec: ColumnChainSpec,
  solvedDimensions: readonly SolvedStaveDimension[],
): JointSolveResult {
  const staves = spec.staves;
  const n = staves.length;
  const closedLoop = spec.closedLoop ?? spec.form === 'BOX_4';
  const issues: DfmIssue[] = [];
  const joints: SolvedStaveJoint[] = [];
  let hasBlocked = false;

  for (let i = 0; i < n; i++) {
    const stave = staves[i]!;
    const dim = solvedDimensions[i];

    const hasPrev = i > 0 || (closedLoop && n >= 3);
    const leftJoint = hasPrev ? stave.jointToPrev : undefined;
    const hasNext = i < n - 1 || (closedLoop && n >= 3);
    const nextStave = hasNext ? staves[(i + 1) % n] : undefined;
    const rightJoint = nextStave?.jointToPrev;

    const leftRes = resolveJointEdge(leftJoint, stave.miterEdges.left, stave.id, 'left', issues);
    const rightRes = resolveJointEdge(rightJoint, stave.miterEdges.right, stave.id, 'right', issues);
    if (leftRes.blocked || rightRes.blocked) {
      hasBlocked = true;
    }

    const topBevelDeg = round4(resolveFreeEdgeBevel(stave.miterEdges.top));
    const bottomBevelDeg = round4(resolveFreeEdgeBevel(stave.miterEdges.bottom));
    if (topBevelDeg > 82.5 || bottomBevelDeg > 82.5) {
      hasBlocked = true;
      issues.push({
        code: 'MITER_ANGLE_INFEASIBLE',
        severity: 'BLOCKED',
        message: `Stave "${stave.id}" top/bottom miter bevel exceeds 82.5° physical limit.`,
        anchor: { partId: stave.id, field: 'miterEdges' },
      });
    }

    const edgeBevelsDeg: Partial<Record<EdgeCode, number>> = {};
    if (leftRes.bevelDeg > 0) edgeBevelsDeg.L1 = leftRes.bevelDeg;
    if (rightRes.bevelDeg > 0) edgeBevelsDeg.L2 = rightRes.bevelDeg;
    if (topBevelDeg > 0) edgeBevelsDeg.W1 = topBevelDeg;
    if (bottomBevelDeg > 0) edgeBevelsDeg.W2 = bottomBevelDeg;

    const bevelOrientation: BevelOrientation =
      leftRes.orientation === 'RE_ENTRANT' || rightRes.orientation === 'RE_ENTRANT'
        ? 'RE_ENTRANT'
        : 'OUTER';

    joints.push({
      staveId: stave.id,
      index: i,
      leftBevelDeg: leftRes.bevelDeg,
      rightBevelDeg: rightRes.bevelDeg,
      topBevelDeg,
      bottomBevelDeg,
      leftBevelOrientation: leftRes.orientation,
      rightBevelOrientation: rightRes.orientation,
      bevelOrientation,
      leftSetbackMm: dim?.leftExtensionMm ?? 0,
      rightSetbackMm: dim?.rightExtensionMm ?? 0,
      leftInteriorAngleDeg: leftRes.interiorAngleDeg,
      rightInteriorAngleDeg: rightRes.interiorAngleDeg,
      edgeBevelsDeg,
    });
  }

  if (hasBlocked || issues.some(iss => iss.severity === 'BLOCKED')) {
    return {
      status: 'BLOCKED',
      issues,
      joints: [],
    };
  }

  return {
    status: issues.some(iss => iss.severity === 'WARNING') ? 'WARNING' : 'OK',
    issues,
    joints,
  };
}
