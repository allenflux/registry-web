import { getAuth } from "firebase/auth";
import { useAuthState } from "react-firebase-hooks/auth";
import { REGISTRY_SELF_HOSTED } from "@/src/constants";

/**
 * Custom hook that wraps useAuthState with Firebase auth instance
 * This allows for easier mocking in Storybook
 */
const useHostedFirebaseUser = () => {
  const auth = getAuth();
  return useAuthState(auth);
};

const useAnonymousUser = (): ReturnType<typeof useAuthState> => [undefined, false, undefined];

export const useFirebaseUser = REGISTRY_SELF_HOSTED ? useAnonymousUser : useHostedFirebaseUser;
