// How a number looks, in the answers of the commands and in the page.
export const digits = value => value.toFixed(value >= 100 ? 0 : value >= 1 ? 1 : 2);
export const percent = share => (share * 100).toFixed(1) + ' %';
/** How much larger or smaller the second value is, such as "+12 %". */
export const changeOf = (before, after) => before ? `${after < before ? '−' : '+'}${Math.abs((after / before - 1) * 100).toFixed(0)} %` : 'new';
