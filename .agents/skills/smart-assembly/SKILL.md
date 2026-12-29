---
name: smart-assembly
description: Build or test Kardo Studio snap candidates, face picking, anchor alignment, mates and persistent host attachments.
---

Inspect computeCompositeSnapTransform, snapCompositeSubItem in studio-store.ts, geometry/parametric/coordinates.ts and pair-relation-helpers.ts. Distinguish transient pointer snapping from a persisted relation. A centred paste alone does not establish a mate.

Resolve source anchor, target row and face, local axes, normal and offset. Rank candidates deterministically and preview the chosen face and gap. Keep screen-space capture radius separate from physical tolerance. Offer a way to cancel before a single history commit. Require compatible geometry for attach, join or cut.

Test rotated and mirrored parents, front/back, edge ties, zero-gap contact, interference and missing hosts. Resize and reload the parent. Verify the relation follows its declared rule or explicitly flags an orphan. Never silently rebind to the first row.
