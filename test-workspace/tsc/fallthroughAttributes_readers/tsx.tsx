/** @jsxImportSource vue */
import Button from './button.vue';

export const declared = <Button label='x' />;
// TSX reads the props of the component, and an attribute that falls through is not among them
// @ts-expect-error
export const attribute = <Button label='x' type='submit' />;
// @ts-expect-error
export const wrongAttribute = <Button type={1} />;
// @ts-expect-error
export const unknown = <Button nope='x' />;
// @ts-expect-error
export const wrongDeclared = <Button label={1} />;
