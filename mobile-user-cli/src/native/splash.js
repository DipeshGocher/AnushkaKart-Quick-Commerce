import BootSplash from "react-native-bootsplash";

// Keeps the logo on screen until fonts and the stored login are ready.
export const preventAutoHideAsync = async () => true;
export const hideAsync = async () => BootSplash.hide({ fade: true });
