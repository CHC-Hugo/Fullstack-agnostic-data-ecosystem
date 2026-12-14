# 為模型新增好友欄位

只有部分功能需要好友時，可以沿用原有欄位建立新定義，並保留資料來源使用的欄位名稱。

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

原始紀錄可存放好友 ID。需要好友物件時需明確載入，並在每個載入器檢查存取權。Card 只選取欄位，無法代替授權檢查。

```sh
node examples/friends.mjs
```

SQLite 範例讀取 Ada 兩次，第二次才包含 Bo。指定有限的載入路徑可避免循環展開。批次讀取與寫入詳見[關聯儲存指南](https://github.com/CHC-Hugo/Fullstack-agnostic-data-ecosystem/blob/main/docs/relations.md)。
