import type { ReactNode } from 'react'

// Grey shapes in the place of what is loading. Each one has the layout of its page, so nothing jumps when the data arrives.

export const Bone = ({ className = '' }: { className?: string }) => <div className={`bg-line ${className.includes('rounded') ? '' : 'rounded-md'} ${className}`} />

const times = (count: number, make: (index: number) => ReactNode) => Array.from({ length: count }, (_, index) => make(index))

function Skeleton({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <div role="status">
      <span className="sr-only">Loading</span>
      <div aria-hidden className={`animate-pulse ${className}`}>
        {children}
      </div>
    </div>
  )
}

const card = 'rounded-2xl border border-line p-5 sm:p-6'

function Lines({ count = 3 }: { count?: number }) {
  const widths = ['w-11/12', 'w-3/4', 'w-5/6', 'w-2/3']
  return <div className="space-y-3">{times(count, (index) => <Bone key={index} className={`h-4 ${widths[index % 4]}`} />)}</div>
}

function Rows({ count = 3 }: { count?: number }) {
  return (
    <div className="divide-y divide-line">
      {times(count, (index) => (
        <div key={index} className="flex items-center gap-4 py-4">
          <Bone className="size-16 shrink-0 rounded-xl" />
          <div className="flex-1 space-y-2.5">
            <Bone className="h-4 w-1/2" />
            <Bone className="h-3.5 w-1/4" />
          </div>
          <Bone className="h-4 w-16" />
        </div>
      ))}
    </div>
  )
}

export function ProductGridSkeleton({ grid }: { grid: string }) {
  return (
    <Skeleton className={grid}>
      {times(6, (index) => (
        <div key={index}>
          <Bone className="aspect-square w-full rounded-xl" />
          <Bone className="mt-4 h-3.5 w-1/4" />
          <Bone className="mt-2.5 h-4 w-3/4" />
          <Bone className="mt-2.5 h-4 w-1/3" />
        </div>
      ))}
    </Skeleton>
  )
}

export function ProductSkeleton() {
  return (
    <Skeleton className="grid gap-8 pt-16 md:grid-cols-2 md:gap-14">
      <Bone className="aspect-square w-full rounded-2xl" />
      <div className="md:pt-4">
        <Bone className="h-9 w-3/4" />
        <Bone className="mb-8 mt-5 h-7 w-28" />
        <Lines count={4} />
        <Bone className="mt-10 h-11 w-64 rounded-lg" />
      </div>
    </Skeleton>
  )
}

/** A title, a wide column and a narrow one: the cart, checkout and an order all look like this. */
export function TwoColumnSkeleton({ rows = 3, form }: { rows?: number; form?: boolean }) {
  return (
    <Skeleton className="pt-2">
      <Bone className="mb-7 h-9 w-56" />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <div className={card}>
          {form ? (
            <div className="grid gap-6 sm:grid-cols-2">
              {times(6, (index) => (
                <div key={index}>
                  <Bone className="mb-2 h-3.5 w-24" />
                  <Bone className="h-11 w-full rounded-lg" />
                </div>
              ))}
            </div>
          ) : (
            <Rows count={rows} />
          )}
        </div>
        <div className={card}>
          <Bone className="mb-5 h-5 w-32" />
          <Lines count={4} />
          <Bone className="mt-6 h-11 w-full rounded-lg" />
        </div>
      </div>
    </Skeleton>
  )
}

export function OrderSkeleton() {
  return (
    <Skeleton className="space-y-6">
      <Bone className="mt-2 h-9 w-52" />
      <div className={card}>
        <div className="flex gap-4">
          <Bone className="size-12 shrink-0 rounded-full" />
          <div className="flex-1 space-y-3">
            <Bone className="h-6 w-60" />
            <Bone className="h-4 w-2/3" />
          </div>
        </div>
        <Bone className="mt-8 h-2 w-full" />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <div className={card}>
          <Rows />
        </div>
        <div className={card}>
          <Lines count={5} />
        </div>
      </div>
    </Skeleton>
  )
}

export function OrderListSkeleton() {
  return (
    <Skeleton className="space-y-4">
      <Bone className="mb-6 mt-2 h-9 w-48" />
      {times(4, (index) => (
        <div key={index} className={card}>
          <div className="flex justify-between">
            <Bone className="h-4 w-40" />
            <Bone className="h-5 w-20 rounded-full" />
          </div>
          <div className="mt-5 flex items-center gap-4">
            <Bone className="size-16 rounded-xl" />
            <Bone className="h-4 w-1/2" />
          </div>
        </div>
      ))}
    </Skeleton>
  )
}

export function TableSkeleton({ columns }: { columns: number }) {
  return (
    <Skeleton>
      <div className="hidden h-10 bg-wash lg:block" />
      <div className="divide-y divide-line">
        {times(10, (index) => (
          <div key={index} className="flex items-center gap-8 px-4 py-4 sm:px-8">
            <div className="flex-[2] space-y-2">
              <Bone className="h-4 w-2/3" />
              <Bone className="h-3 w-1/3" />
            </div>
            {times(columns - 1, (cell) => (
              <div key={cell} className="hidden flex-1 lg:block">
                <Bone className="h-4 w-3/4" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </Skeleton>
  )
}

export function DashboardSkeleton() {
  return (
    <Skeleton>
      <Bone className="mb-5 h-9 w-48" />
      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <div className={card}>
          <Bone className="h-4 w-44" />
          <Bone className="mt-3 h-10 w-36" />
          <div className="mt-10 flex h-52 items-end gap-3">
            {times(14, (index) => (
              <div key={index} className={`flex-1 rounded-t bg-line ${['h-1/4', 'h-2/3', 'h-1/2', 'h-5/6', 'h-1/3'][index % 5]}`} />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-5">{times(4, (index) => <Bone key={index} className="min-h-32 rounded-xl" />)}</div>
        {times(2, (index) => (
          <div key={index} className={card}>
            <Lines count={5} />
          </div>
        ))}
      </div>
    </Skeleton>
  )
}

export function CardsSkeleton({ count = 2 }: { count?: number }) {
  return (
    <Skeleton className="space-y-5">
      {times(count, (index) => (
        <div key={index} className={card}>
          <Bone className="mb-5 h-5 w-40" />
          <Lines count={4} />
        </div>
      ))}
    </Skeleton>
  )
}
