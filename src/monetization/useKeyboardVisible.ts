import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';

/**
 * With windowSoftInputMode="adjustResize" a bottom banner would ride up on top
 * of the keyboard, right where the user is typing — AdMob treats that as an
 * accidental-click placement. Callers hide the banner while this is true.
 */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setVisible(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setVisible(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return visible;
}
