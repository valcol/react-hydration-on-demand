import React, { useState, useRef, useEffect, useLayoutEffect } from "react";
import exenv from "exenv";

const isClientSide = exenv.canUseDOM;
const EMPTY_CONTENT = { __html: "" };

const eventListenerOptions = {
    once: true,
    capture: true,
    passive: true,
};

const getDisplayName = (WrappedComponent) => {
    return WrappedComponent.displayName || WrappedComponent.name || "Component";
};

const withHydrationOnDemandServerSide =
    (WrappedComponent) =>
    ({ wrapperProps = {}, ...props }) => {
        const { as: WrapperComponent = 'section', ...wrapperPropsRest } = wrapperProps || {};
        return (
            <WrapperComponent data-hydration-on-demand={true} {...wrapperPropsRest}>
                <WrappedComponent {...props} />
            </WrapperComponent>
        );
    };

const withHydrationOnDemandClientSide =
    ({
        disableFallback = false,
        isInputPendingFallbackValue = true,
        on = [],
        onBefore,
        whenInputPending = false,
    }) =>
    (WrappedComponent) => {
        const WithHydrationOnDemand = ({
            forceHydration = false,
            wrapperProps = {},
            ...props
        }) => {
            const { as: WrapperComponent = 'section', ...wrapperPropsRest } = wrapperProps || {};
            const rootRef = useRef(null);
            const cleanupFunctions = useRef([]);

            const isInputPending = () => {
                const isInputPending =
                    navigator?.scheduling?.isInputPending?.();
                return isInputPending ?? isInputPendingFallbackValue;
            };

            const getDefaultHydrationState = () => {
                const isNotInputPending = whenInputPending && !isInputPending();
                return (isNotInputPending || forceHydration) && !onBefore;
            };

            const [isHydrated, setIsHydrated] = useState(
                getDefaultHydrationState()
            );

            const cleanUp = () => {
                cleanupFunctions.current.forEach((fn) => fn());
                cleanupFunctions.current = [];
            };

            const hydrate = async () => {
                cleanUp();
                if (isHydrated) return;

                if (onBefore) await onBefore();
                setIsHydrated(true);
            };

            const initDOMEvent = (type, getTarget = () => rootRef.current) => {
                const target = getTarget();
                target.addEventListener(type, hydrate, eventListenerOptions);
                cleanupFunctions.current.push(() => {
                    if (!target) return;
                    target.removeEventListener(
                        type,
                        hydrate,
                        eventListenerOptions
                    );
                });
            };

            const initTimeout = (delay = 2000) => {
                if (delay <= 0) return;

                const timeout = setTimeout(hydrate, delay);
                cleanupFunctions.current.push(() => clearTimeout(timeout));
            };

            const initIdleCallback = () => {
                if (!("requestIdleCallback" in window)) {
                    initTimeout();
                    return;
                }

                const idleCallback = requestIdleCallback(
                    () => requestAnimationFrame(() => hydrate()),
                    { timeout: 500 }
                );

                if (!("cancelIdleCallback" in window)) return;

                cleanupFunctions.current.push(() => {
                    cancelIdleCallback(idleCallback);
                });
            };

            const initIntersectionObserver = (
                getOptions = Function.prototype
            ) => {
                if (!("IntersectionObserver" in window)) {
                    hydrate();
                    return;
                }

                const options = getOptions();
                // An intersecting entry can legitimately report an
                // intersectionRatio of 0 (edge-adjacent or zero-area target),
                // and with the default threshold no further notification comes
                // until the target leaves and re-enters: rely on isIntersecting
                // only, and look at every entry of the batch.
                const observer = new IntersectionObserver((entries) => {
                    if (!entries.some((entry) => entry.isIntersecting)) return;

                    hydrate();
                }, options);

                cleanupFunctions.current.push(() => {
                    if (!observer) return;
                    observer.disconnect();
                });

                observer.observe(rootRef.current);
            };

            const initEvent = (type, options) => {
                switch (type) {
                    case "delay":
                        initTimeout(options);
                        break;
                    case "visible":
                        initIntersectionObserver(options);
                        break;
                    case "idle":
                        initIdleCallback();
                        break;
                    default:
                        initDOMEvent(type, options);
                }
            };

            useLayoutEffect(() => {
                if (isHydrated) return;

                if (forceHydration) {
                    hydrate();
                    return;
                }

                const wasRenderedServerSide = !!rootRef.current.getAttribute(
                    "data-hydration-on-demand"
                );
                const shouldHydrate =
                    !wasRenderedServerSide && !disableFallback;

                if (shouldHydrate) hydrate();
            }, [forceHydration]);

            useEffect(() => {
                if (isHydrated) return;

                on.forEach((event) =>
                    Array.isArray(event)
                        ? initEvent(...event)
                        : initEvent(event)
                );
                return cleanUp;
            }, []);

            if (!isHydrated)
                return (
                    <WrapperComponent
                        ref={rootRef}
                        dangerouslySetInnerHTML={EMPTY_CONTENT}
                        suppressHydrationWarning
                        {...wrapperPropsRest}
                    />
                );

            return (
                <WrapperComponent {...wrapperPropsRest}>
                    <WrappedComponent {...props} />
                </WrapperComponent>
            );
        };

        WithHydrationOnDemand.displayName = `withHydrationOnDemand(${getDisplayName(
            WrappedComponent
        )})`;

        return WithHydrationOnDemand;
    };
const withHydrationOnDemand = (options = {}) => {
    if (isClientSide) return withHydrationOnDemandClientSide(options);

    return withHydrationOnDemandServerSide;
};

export default withHydrationOnDemand;
