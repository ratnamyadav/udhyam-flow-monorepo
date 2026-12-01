// Small text actions in table rows (Edit, Remove, No-show…). Touch screens
// get a 40px-tall target at any width, including landscape tablets; mouse
// users keep the dense desktop row.
const BASE =
  'inline-flex items-center pointer-coarse:min-h-10 pointer-coarse:px-1 text-ink-mute disabled:opacity-50';

export const ROW_ACTION = `${BASE} hover:text-ink`;
export const ROW_ACTION_DANGER = `${BASE} hover:text-danger`;
