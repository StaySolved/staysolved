// client/src/utils/pressable.test.js
// Something clickable that is not a button is one to a keyboard: Enter and Space press it,
// a key pressed in something inside it does not.

import { pressable } from './pressable';

const keyDown = (props, key, target) => {
  const event = { key, target, currentTarget: 'self', preventDefault: vi.fn() };
  props.onKeyDown(event);
  return event;
};

describe('pressable', () => {
  it('is a button reached with Tab, pressed by a click, Enter or Space', () => {
    const onPress = vi.fn();
    const props = pressable(onPress);
    expect(props).toMatchObject({ role: 'button', tabIndex: 0, onClick: onPress });
    expect(keyDown(props, 'Enter', 'self').preventDefault).toHaveBeenCalled();
    keyDown(props, ' ', 'self');
    keyDown(props, 'a', 'self');
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  it('leaves a key pressed in a field or button inside it alone', () => {
    const onPress = vi.fn();
    keyDown(pressable(onPress), 'Enter', 'a field inside');
    expect(onPress).not.toHaveBeenCalled();
  });
});
