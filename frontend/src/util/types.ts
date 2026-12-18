/** type-safe lookup of value on object (avoids in-situ casting object or keys) */
export const getValue = <Value>(
  object: Record<PropertyKey, Value>,
  key: PropertyKey | undefined,
) => {
  /** if key defined and exists in object */
  if (key && key in object)
    /** return value, maintaining original type */
    return object[key] as Value;
  /** otherwise, return undefined */
};

/** type-safe object fromEntries */
export const fromEntries = <Key extends PropertyKey, Value>(
  entries: [Key, Value][],
): Record<Key, Value> => Object.fromEntries(entries) as Record<Key, Value>;

/** type-safe object entries */
export const entries = <Key extends PropertyKey, Value>(
  object: Record<Key, Value>,
): [Key, Value][] => Object.entries(object) as [Key, Value][];

/** type-safe map object keys and values */
export const mapEntries = <
  Key extends PropertyKey,
  Value,
  NewKey extends PropertyKey,
  NewValue,
>(
  object: Record<Key, Value>,
  func: (key: Key, value: Value) => [NewKey, NewValue],
): Record<NewKey, NewValue> =>
  fromEntries(entries(object).map(([key, value]) => func(key, value)));
