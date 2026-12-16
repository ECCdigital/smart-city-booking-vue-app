/** The navigation whose session check is running, if any. */
let checkedNavigation = null;

/**
 * Run the session check of a navigation. Until it settles, a login redirect
 * returns to `target`, whichever request finds the session dead: the address
 * bar still shows the page being left.
 * @template T
 * @param {string} target app path incl. query
 * @param {() => Promise<T>} check
 * @returns {Promise<T>}
 */
export async function checkSessionFor(target, check) {
  const navigation = { target };
  checkedNavigation = navigation;
  try {
    return await check();
  } finally {
    // A later navigation has taken over: its target stands
    if (checkedNavigation === navigation) checkedNavigation = null;
  }
}

/** @returns {string|undefined} target of the navigation being checked */
export function checkedNavigationTarget() {
  return checkedNavigation?.target;
}
