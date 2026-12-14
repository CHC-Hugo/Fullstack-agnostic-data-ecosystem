import { defineEntity, field } from '@faehq/entity';

export const Member = defineEntity('Member', {
  id: field.string(),
  name: field.string().from('display_name'),
  email: field.email(),
  phone: field.string().optional(),
});

export default Member.extend({
  friends: field.many().from('friend_ids'),
});
