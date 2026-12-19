import {github, preview, verifiedSource, publishPR, verifyPR} from './github.mjs';
import {deploy, openPreview} from './deploy.mjs';
import {ReviewError} from './reviews.mjs';
export const releaseActions = [
  'prepareRelease',
  'publishRelease',
  'deployRelease',
  'openPreview',
];
export async function releaseAction(s, body, db, connection, auth = github, launch = deploy) {
  if (
    !s ||
    s.status !== 'completed' ||
    s.version !== body.version ||
    !s.delivery?.commit ||
    body.commit !== s.delivery.commit
  )
    throw new ReviewError('Refresh the completed build before releasing.');
  const r = s.release;
  if (body.action === 'openPreview') {
    await openPreview(s, connection);
    return s;
  }
  verifiedSource(s);
  if (body.action === 'prepareRelease') {
    if (r?.number) throw new ReviewError('This build already has a pull request.');
    const target = await preview(s, body.repo, auth());
    return db.save({...s, release: target});
  }
  if (
    !r ||
    r.commit !== body.commit ||
    body.confirmed !== true ||
    body.repo !== r.repo ||
    body.branch !== r.branch ||
    body.baseSha !== r.baseSha
  )
    throw new ReviewError('Confirm the displayed repository and exact commit.');
  const api = auth();
  if (body.action === 'publishRelease' && !r.number) {
    const approved = db.save({
      ...s,
      release: {...r, approvedAt: new Date().toISOString(), error: null},
    });
    return publishPR(approved, db.save, api);
  }
  if (
    body.action === 'deployRelease' &&
    r.number &&
    !r.deployment &&
    body.head === r.head &&
    body.number === r.number
  ) {
    const check = () => verifyPR(s, api);
    await check();
    const approved = db.save({
      ...s,
      release: {...r, deployApprovedAt: new Date().toISOString(), error: null},
    });
    const deployment = await launch(approved, connection, check);
    return db.save({...approved, release: {...approved.release, deployment}});
  }
  throw new ReviewError('This release action is unavailable.');
}
