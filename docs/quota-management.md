# Quota

Quota is how many units you can spend on API calls. Check the [cost list](../data/api-method-quota-and-permissions.json) or call `getQuotaCost` to find the cost of a call.

| Units | Example             |
| ----- | ------------------- |
| 0     | `getQuota`          |
| 1     | `getOrgAnalytics`   |
| 100   | `batchPackageFetch` |

## Check what you have

```typescript
import { SocketSdk } from '@socketsecurity/sdk'

const client = new SocketSdk('your-api-token')
const quota = await client.getQuota()
if (quota.success) {
  console.log(quota.data.quota)
}
```

For a fresh count, leave the client cache off. It is off by default.

## Plan your calls

```typescript
import {
  calculateTotalQuotaCost,
  getMethodsByQuotaCost,
  getQuotaCost,
  hasQuotaForMethods,
} from '@socketsecurity/sdk'

getQuotaCost('batchPackageFetch') // 100
getQuotaCost('getQuota') // 0

const planned = ['batchPackageFetch', 'getOrgAnalytics']
calculateTotalQuotaCost(planned) // 101
hasQuotaForMethods(50, planned) // false

getMethodsByQuotaCost(0).includes('getQuota') // true
```

List each call once per request. A stream can send more than one request, based on its chunk size. The helpers add up the method names you pass. They throw if a name has no cost entry.
