/**
 * Adapted from HextaUI by Preet Suthar.
 * Source: https://hextaui.com/docs/ui-sdk-segmented-control
 * Dotmira reference: dm-0d74547c240471a5.
 * Modified to use the application's theme and class-name utility.
 *
 * MIT License
 *
 * Copyright (c) 2026 Preet Suthar
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
"use client"

import * as React from "react"
import * as SegmentedControlPrimitive from "@ui-sdk/react/segmented-control"
import { cn } from "@/lib/utils"
import "./ui-sdk-segmented-control.css"

type ClassName<State> =
  string | ((state: State) => string | undefined) | undefined

function mergeClassName<State>(base: string, className: ClassName<State>) {
  return typeof className === "function"
    ? (state: State) => cn(base, className(state))
    : cn(base, className)
}

type SegmentedControlSize = "sm" | "default" | "lg"

type SegmentedControlProps<T extends string = string> = React.ComponentProps<
  typeof SegmentedControlPrimitive.SegmentedControl<T>
> & {
  size?: SegmentedControlSize
}

function SegmentedControl<T extends string = string>({
  className,
  size = "default",
  children,
  ...props
}: SegmentedControlProps<T>) {
  const [ready, setReady] = React.useState(false)

  React.useEffect(() => {
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setReady(true))
    })
    return () => {
      cancelAnimationFrame(first)
      cancelAnimationFrame(second)
    }
  }, [])

  return (
    <SegmentedControlPrimitive.SegmentedControl<T>
      data-size={size}
      data-ready={ready ? "" : undefined}
      className={mergeClassName(
        "sdk-segmented-control",
        className
      )}
      {...props}
    >
      {(state) => (
        <>
          <SegmentedControlIndicator />
          {typeof children === "function" ? children(state) : children}
        </>
      )}
    </SegmentedControlPrimitive.SegmentedControl>
  )
}

function SegmentedControlIndicator({
  className,
  ...props
}: React.ComponentProps<
  typeof SegmentedControlPrimitive.SegmentedControlIndicator
>) {
  return (
    <SegmentedControlPrimitive.SegmentedControlIndicator
      className={mergeClassName(
        "sdk-segmented-indicator",
        className
      )}
      {...props}
    />
  )
}

function isIconOnly(children: React.ReactNode) {
  const nodes = React.Children.toArray(children)
  return (
    nodes.length > 0 &&
    nodes.every(
      (node) =>
        React.isValidElement(node) &&
        (typeof node.type !== "string" || node.type === "svg")
    )
  )
}

function SegmentedControlItem({
  className,
  children,
  ...props
}: React.ComponentProps<
  typeof SegmentedControlPrimitive.SegmentedControlItem
>) {
  const iconOnly = typeof children !== "function" && isIconOnly(children)

  return (
    <SegmentedControlPrimitive.SegmentedControlItem
      data-icon-only={iconOnly ? "" : undefined}
      className={mergeClassName(
        "sdk-segmented-item",
        className
      )}
      {...props}
    >
      {children}
    </SegmentedControlPrimitive.SegmentedControlItem>
  )
}

const createSegmentedControlController =
  SegmentedControlPrimitive.createSegmentedControlController

export {
  SegmentedControl,
  SegmentedControlItem,
  createSegmentedControlController,
}
export type { SegmentedControlProps, SegmentedControlSize }
export type {
  SegmentedControlController,
  SegmentedControlState,
  SegmentedControlItemState,
  SegmentedControlOrientation,
} from "@ui-sdk/react/segmented-control"
