/** Describe the JSON accepted before the Entity Service maps it. */
export function toRawSchema<T>(contract: {
  toJSONSchema(options: { io: 'input'; target: 'draft-2020-12' }): T;
}): T {
  return contract.toJSONSchema({ io: 'input', target: 'draft-2020-12' });
}
