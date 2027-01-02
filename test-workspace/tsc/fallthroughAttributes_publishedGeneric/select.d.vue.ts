// dprint-ignore-file
// The declaration file of a generic component as 4.0.0-alpha.13 to alpha.20 wrote it: it looks up the attributes that it
// does not declare itself, and takes the names that the call site writes, and their other forms, as its last arguments.
declare const __VLS_handle: <T>() => Promise<{
    props: import('vue').PublicProps & __VLS_PrettifyGlobal<({
        type: {
            options: T[];
        };
    })['type']>;
    expose: (exposed: {}) => void;
    attrs: any;
    slots: {
        default?: (props: {
            option: T;
        }) => any;
    };
    emit: {};
    __VLS_ft: ([(props: import("vue").SelectHTMLAttributes & import("vue").ReservedProps) => void])[0];
}>;
declare const _default: __VLS_PrettifyGlobal.C['type'];
export default _default;
type __VLS_PrettifyGlobal<T> = (T extends any ? {
    [K in keyof T]: T[K];
} : {
    [K in keyof T as K]: T[K];
}) & {};
declare namespace __VLS_PrettifyGlobal {
    type C = {
        type: (<T, __VLS_W extends string = never, __VLS_F = {}, __VLS_X = FtExtraIn<S<T>, __VLS_W, __VLS_F>>(props: S<T>['props'] & (__VLS_X extends unknown ? NoInfer<__VLS_X> : never), ctx?: {
            attrs: any;
            emit: S<T>['emit'];
            slots: Partial<S<T>['slots']>;
        }, exposed?: S<T>['expose'], setup?: Promise<S<T>>, written?: __VLS_W, forms?: __VLS_F) => import('vue').VNode & {
            __ctx?: __VLS_PrettifyGlobal<S<T>> & {
                props?: __VLS_X;
            };
            __VLS_ftLevel: {
                props: S<T>['props'];
                __VLS_ft: S<T>['__VLS_ft'];
            };
        }) & {
            readonly __fallthroughAttributes?: true;
            __VLS_ftSetup: typeof __VLS_handle;
        };
    };
    type S<T> = typeof __VLS_handle<T> extends () => Promise<infer R> ? R : never;
    type FtExtraIn<S, W, F> = [W] extends [never] ? {} : string extends W ? {} : S extends {
        props: infer P;
    } ? ([keyof F & keyof P] extends [never] ? unknown : FtTakeForms<P, W & F[keyof F & keyof P], F>) & FtRest<S, Exclude<W, keyof P | F[keyof F & keyof P]>, F, never> : {};
    type FtTakeForms<P, K, F> = {
        [X in K & keyof F]?: P[F[X] & keyof P];
    };
    type FtRest<C, N, F, S> = [N] extends [never] ? {} : C extends {
        __VLS_ft?: infer L;
        __VLS_ftOf?: infer M;
        __ctx?: {
            __VLS_ft: infer L;
            __VLS_ftOf?: infer M;
        };
    } ? M extends S ? {} : [L] extends [never] ? FtLast<C, N> : FtLevel<L, N, F, unknown extends M ? S : S | M> : FtLast<C, N>;
    type FtLast<C, N> = 0 extends 1 & C ? {
        [K in N & string]?: unknown;
    } : C extends {
        __VLS_ftOpen: true;
    } ? {
        [K in N & string]?: unknown;
    } : C extends new (...args: any) => any ? [C] extends [{
        readonly __fallthroughAttributes?: true;
    }] ? {} : {
        [K in N & string]?: unknown;
    } : {};
    type FtLevel<C, N, F, S> = C extends new (...args: any) => {
        $props: infer P;
    } ? FtLevelIn<P, C, N, F, S> : unknown extends C ? never : C extends {
        __VLS_ftAll: infer L;
    } ? FtAll<L, N, F, S> : FtLevelIn<FtProps<C>, C, N, FtFormsAt<C, F>, S>;
    type FtLevelIn<P, C, N, F, S> = P extends any ? FtTake<P, N & keyof P> & ([keyof F & keyof P] extends [never] ? unknown : FtTakeForms<P, N & F[keyof F & keyof P], F>) & FtRest<C, Exclude<N, keyof P | F[keyof F & keyof P]>, F, S> : never;
    type FtAll<L, N, F, S> = L extends [infer H, ...infer R] ? FtLevel<H, N, F, S> & FtAll<R, N, F, S> : {};
    type FtProps<C> = C extends {
        __ctx?: {
            props: infer P;
        };
    } ? {
        [X in keyof NonNullable<P>]: NonNullable<P>[X] extends infer F ? F extends (...args: infer A) => infer R ? {
            f(...args: A): R;
        }['f'] : F : never;
    } : C extends {
        __ctx?: {
            props?: infer P;
        };
    } ? NonNullable<P> : C extends (props: infer P, ...args: any) => any ? P : {};
    type FtFormsAt<C, F> = 1 extends F[keyof F] ? C extends ((...args: any) => any) & ({
        __VLS_ft: unknown;
    } | {
        __VLS_ftOpen: true;
    }) ? F : C extends (...args: any) => any ? {
        [X in keyof F as 1 extends F[X] ? never : X]: F[X];
    } : F : F;
    type FtTake<P, K extends keyof P> = {
        [X in K]?: P[X];
    };
}
