import { useEffect } from "react";
import { Linking } from "react-native";
import { hrefFromUrl, router } from "./router";

// Links that open the app (https://anushkaconnect.com/... and anushkaconnect://...) go to the same page path.
export function openInitialUrl() {
  Linking.getInitialURL()
    .then((url) => {
      if (!url) return;
      const href = hrefFromUrl(url);
      if (href && href !== "/") router.push(href);
    })
    .catch(() => {});
}

export function useDeepLinks() {
  useEffect(() => {
    const sub = Linking.addEventListener("url", ({ url }) => {
      const href = hrefFromUrl(url);
      if (href) router.push(href);
    });
    return () => sub.remove();
  }, []);
}
