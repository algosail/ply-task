# @plylang/task

Cold, cancellable asynchronous tasks.

- [Core](#plylangtaskcore)

### Words

#### `.sleep ( Num -- ( Task Unit ) ) ::`

Delays delivery by the given number of milliseconds. Starts on fork.

```ply
1000 sleep [ drop [ unit ] Effect ] fork perform dup cancel perform drop cancel perform  ' => unit
```

#### `.timeout ( Num ( Task a ) -- ( Task ( Maybe a ) ) ) ::`

Races a Task against a timer in milliseconds.
Delivers Just on completion, or Nothing if the timer expires first.

### Re-exports

- [Core](#plylangtaskcore): `Task`, `Cancel`, `Promise`, `fork`, `cancel`, `never`, `promise`, `toPromise`, `thenRight`, `fromEffect`, `race`, `parallel`, `bracket`

---

## @plylang/task/Core

Core cold cancellable Task type, Monad instances, Promise interop, and concurrency combinators (fromEffect, race, parallel, bracket).

### Types

#### `.Task ( a. Done a | Never | Launch ( Scope ( Reply a ) -- ) ) ;`

A cold computation of one value. Building it starts nothing.

#### `.Cancel ( Cancel ( Effect Unit ) ) ==`

The cancellation handle for one forked Task.

#### `.Promise ( a. ) *`

An opaque host JavaScript Promise.

### Instances

- `Functor Task`
- `Apply Task`
- `Applicative Task`
- `Chain Task`
- `Monad Task`

### Words

#### `.cancel ( Cancel -- ( Effect Unit ) ) ::`

Returns the cancellation Effect. Safe to perform more than once.

```ply
7n of [ drop [ unit ] Effect ] fork perform dup cancel perform drop cancel perform  ' => unit
```

#### `.fork ( ( Task a ) ( a -- ( Effect Unit ) ) -- ( Effect Cancel ) ) ::`

Returns an Effect that starts the Task and delivers its result to the callback.

#### `.never ( -- ( Task a ) ) ::`

A Task that never delivers a value.

#### `.makeTask ( ( ( a -- ( Effect Unit ) ) -- ( Effect Unit ) ) -- ( Task a ) ) ::`

Creates a cold Task from a starter callback returning a cancellation Effect.

#### `.promise ( ( -- ( Promise a ) ) -- ( Task ( Either Str a ) ) ) ::`

Wraps a lazy host Promise factory as a Task. Rejections arrive as Left.

#### `.toPromise ( a. ( Task a ) -- ( Promise a ) ) ::`

Starts a Task and returns a host JavaScript Promise that resolves with its value.

```ply
40n of [ 2n add ] map toPromise  ' => 42n
```

#### `.thenRight ( ( Task ( Either Str a ) ) ( a -- ( Task ( Either Str b ) ) ) -- ( Task ( Either Str b ) ) ) ::`

Runs the next step only when the previous Task delivered Right.

#### `.fromEffect ( ( Effect a ) -- ( Task a ) ) ::`

Lifts an Effect into a cold Task. The Effect runs when the Task is forked.

#### `.race ( ( Task a ) ( Task a ) -- ( Task a ) ) ::`

Forks both Tasks concurrently; delivers the first result and cancels the other.

#### `.parallel ( ( Array ( Task a ) ) -- ( Task ( Array a ) ) ) ::`

Forks all Tasks concurrently and delivers their results in original index order.

#### `.bracket ( ( Task a ) ( a -- ( Effect Unit ) ) ( a -- ( Task b ) ) -- ( Task b ) ) ::`

Acquires a resource, runs a Task with it, and guarantees release runs once
on completion or cancellation.

