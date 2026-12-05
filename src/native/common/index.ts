/**
 * Shared building blocks of the Android app (port of the iOS shared views).
 * API documented in /workspace/android-parity/COMMUN-API.md.
 */
export { EDU, TEAL_GRADIENT, T, CARD, tuVous, isFormalRole } from "./theme";
export {
  EduFormSheet,
  EduSheetBanner,
  EduSheetSection,
  EduSheetHost,
  FasoStripe,
  eduNotice,
  eduConfirm,
  eduPasswordConfirm,
} from "./EduFormSheet";
export { useTabTour, coachTarget, CoachMarkOverlay, TourHelpButton, tourDone, type CoachMarkStep } from "./CoachMarks";
export {
  NativeSideMenu,
  nativeMenuSections,
  nativeMenuTitle,
  isMenuItemActive,
  type NativeMenuItem,
  type NativeMenuSection,
  type NativeIdentity,
} from "./SideMenu";
export { HeaderAvatar } from "./HeaderAvatar";
export {
  usePushFocus,
  pushHighlight,
  focusIds,
  usePushState,
  requestAndRegisterPush,
  unregisterPush,
  refreshPushStatus,
  routeOfScreen,
  type PushFocus,
} from "./push";
export { PushBridge } from "./PushBridge";
export { PushPrefsCard, EduSwitch, PUSH_KINDS } from "./PushPrefsCard";
export { NativeReleaseCheck, ReleaseSheet, useReleaseCheck } from "./ReleaseCheck";
export { WriteToSchoolButton, sendToAdministration, fetchSchoolAdminIds } from "./WriteToSchoolButton";
export { signInErrorText, WRONG_CREDENTIALS } from "./loginErrors";
