# Add friends to a model

Use a new definition when only one feature needs friends. This example reuses the original fields and preserves the provider’s wire names.

```ts
import { defineEntity, field, type EntityOf, type RawOf } from '@faehq/entity';

const User = defineEntity('User', {
  id: field.string(),
  name: field.string().min(1).from('display_name'),
  email: field.email(),
  phone: field.string().optional(),
});
const SocialUser = User.extend({ friends: field.many().from('friend_ids') });
type Row = RawOf<typeof SocialUser>;
type Profile = EntityOf<typeof SocialUser>;
const Card = SocialUser.pick('id', 'name');
```

The raw row can store friend IDs. Load related objects explicitly and enforce access in every loader. A projection such as Card only selects fields. It cannot authorize reads.

```sh
node examples/friends.mjs
```

The SQLite example reads Ada twice. Only the second result includes Bo. Select finite paths to stop cycles. For writes and batching see [relation storage](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/docs/relations.md).
