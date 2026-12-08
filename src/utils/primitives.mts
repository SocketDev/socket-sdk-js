/**
 * @file Built-in functions captured for SDK parsing and collection helpers.
 */
export const ArrayIsArray = Array.isArray
export const ArrayPrototypeMap = Function.call.bind(Array.prototype.map) as <
  T,
  U,
>(
  values: readonly T[],
  fn: (value: T) => U,
) => U[]
export const DateNow = Date.now
export const ErrorCtor = Error
export const MapCtor = Map
export const PromiseWithResolvers = Promise.withResolvers?.bind(Promise)
export const SetCtor = Set
export const StringPrototypeEndsWith = Function.call.bind(
  String.prototype.endsWith,
) as (value: string, suffix: string) => boolean
export const StringPrototypeToLowerCase = Function.call.bind(
  String.prototype.toLowerCase,
) as (value: string) => string
export const StringPrototypeTrim = Function.call.bind(
  String.prototype.trim,
) as (value: string) => string
export const URLSearchParamsCtor = URLSearchParams
