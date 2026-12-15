import Vue from "vue";

/** The trigger of the upload's visibility within `root`. */
export function visibilityTrigger(root = document) {
  return root.querySelector("[data-test='media-visibility']");
}

/** The choice behind the trigger, once open (it detaches into `data-app`). */
export function visibilityMenu() {
  return document.querySelector(
    ".v-menu__content.menuable__content__active .media-visibility"
  );
}

/** Opens the choice behind the trigger within `root`. */
export async function openVisibility(root) {
  visibilityTrigger(root).click();
  await Vue.nextTick();
  await Vue.nextTick();
  return visibilityMenu();
}

/** Picks the value labelled `label` in the open choice. */
export async function chooseVisibility(label) {
  Array.from(visibilityMenu().querySelectorAll("[role='menuitemradio']"))
    .find((option) => option.textContent.trim().startsWith(label))
    .click();
  await Vue.nextTick();
  await Vue.nextTick();
}

/** Opens the choice within `root` and picks the value labelled `label`. */
export async function pickVisibility(root, label) {
  await openVisibility(root);
  await chooseVisibility(label);
}
