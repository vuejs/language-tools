/** @jsxImportSource vue */
import Button from './button.vue';

export const declared = <Button label='x' />;
export const attribute = <Button label='x' type='submit' />;
// @ts-expect-error
export const wrongAttribute = <Button type={1} />;
// @ts-expect-error
export const unknown = <Button nope='x' />;
// @ts-expect-error
export const wrongDeclared = <Button label={1} />;
