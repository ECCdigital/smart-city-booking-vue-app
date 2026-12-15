/**
 * A page whose address carries the key to a booking, such as a signed link
 * of a mail: it sends no referrer and asks search engines to keep away, as
 * long as it is open.
 */
export default {
  created() {
    const metas = { referrer: "no-referrer", robots: "noindex, nofollow" };
    this.addedMeta = Object.entries(metas).map(([name, content]) => {
      const element = document.createElement("meta");
      element.name = name;
      element.content = content;
      document.head.appendChild(element);
      return element;
    });
  },
  beforeDestroy() {
    this.addedMeta.forEach((element) => element.remove());
  },
};
