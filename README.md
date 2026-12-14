# @plylang/task

Cold, cancellable asynchronous tasks.

- [Core](#plylangtaskcore)

### Words

#### `.def sleep ( Num -- ( Task Unit ) ) ;`

Delays delivery by the given number of milliseconds. Starts on fork.

```ply
1000 sleep [ drop [ unit ] Effect ] fork perform dup cancel perform drop cancel perform  ' => unit
```

#### `.def timeout ( Num ( Task a ) -- ( Task ( Maybe a ) ) ) ;`

Races a Task against a timer in milliseconds.
Delivers Just on completion, or Nothing if the timer expires first.

### Re-exports

- [Core](#plylangtaskcore): `Task`, `Cancel`, `Promise`, `fork`, `cancel`, `never`, `promise`, `toPromise`, `thenRight`, `fromEffect`, `race`, `parallel`, `bracket`

---

## @plylang/task/Core

Core cold cancellable Task type, Monad instances, Promise interop, and concurrency combinators (fromEffect, race, parallel, bracket).

### Types

#### `..opaque Task a ;`

A cold computation of one value. Building it starts nothing.

#### `.newtype Cancel = ( Effect Unit ) ;`

The cancellation handle for one forked Task.

#### `.foreign Promise a ;`

An opaque host JavaScript Promise.

### Instances

- `Functor Task`
- `Apply Task`
- `Applicative Task`
- `Chain Task`
- `Monad Task`

### Words

#### `.def cancel ( Cancel -- ( Effect Unit ) ) ;`

Returns the cancellation Effect. Safe to perform more than once.

```ply
7n of [ drop [ unit ] Effect ] fork perform dup cancel perform drop cancel perform  ' => unit
```

#### `.def fork ( ( Task a ) ( a -- ( Effect Unit ) ) -- ( Effect Cancel ) ) ;`

Returns an Effect that starts the Task and delivers its result to the callback.

#### `.def never ( -- ( Task a ) ) ;`

A Task that never delivers a value.

#### `.def makeTask ( ( ( a -- ( Effect Unit ) ) -- ( Effect Unit ) ) -- ( Task a ) ) ;`

Creates a cold Task from a starter callback returning a cancellation Effect.

#### `.def promise ( ( -- ( Promise a ) ) -- ( Task ( Either Str a ) ) ) ;`

Wraps a lazy host Promise factory as a Task. Rejections arrive as Left.

#### `.def toPromise ( a. ( Task a ) -- ( Promise a ) ) ;`

Starts a Task and returns a host JavaScript Promise that resolves with its value.

```ply
40n of [ 2n add ] map toPromise  ' => 42n
```

#### `.def thenRight ( ( Task ( Either Str a ) ) ( a -- ( Task ( Either Str b ) ) ) -- ( Task ( Either Str b ) ) ) ;`

Runs the next step only when the previous Task delivered Right.

#### `.def fromEffect ( ( Effect a ) -- ( Task a ) ) ;`

Lifts an Effect into a cold Task. The Effect runs when the Task is forked.

#### `.def race ( ( Task a ) ( Task a ) -- ( Task a ) ) ;`

Forks both Tasks concurrently; delivers the first result and cancels the other.

#### `.def parallel ( ( Array ( Task a ) ) -- ( Task ( Array a ) ) ) ;`

Forks all Tasks concurrently and delivers their results in original index order.

#### `.def bracket ( ( Task a ) ( a -- ( Effect Unit ) ) ( a -- ( Task b ) ) -- ( Task b ) ) ;`

Acquires a resource, runs a Task with it, and guarantees release runs once
on completion or cancellation.

