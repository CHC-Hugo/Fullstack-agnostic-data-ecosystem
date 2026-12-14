import { InjectionToken } from '@angular/core';
import type { CoreDataService } from '@faehq/core';

export const FAE_SERVICE = new InjectionToken<CoreDataService>('FAE_SERVICE');
