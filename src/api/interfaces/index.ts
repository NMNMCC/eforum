import {HttpApi} from "effect/unstable/httpapi"

import {AdminGroup} from "./groups/admin"
import {CommentGroup} from "./groups/comment"
import {HealthGroup} from "./groups/health"
import {NotificationGroup} from "./groups/notification"
import {PointsGroup} from "./groups/points"
import {PostGroup} from "./groups/post"
import {ProfileGroup} from "./groups/profile"
import {ReportGroup} from "./groups/report"
import {SearchGroup} from "./groups/search"
import {SectionGroup} from "./groups/section"
import {VoteGroup} from "./groups/vote"

export const Api = HttpApi.make("eforum")
  .add(HealthGroup)
  .add(ProfileGroup)
  .add(SectionGroup)
  .add(PostGroup)
  .add(CommentGroup)
  .add(VoteGroup)
  .add(SearchGroup)
  .add(NotificationGroup)
  .add(ReportGroup)
  .add(AdminGroup)
  .add(PointsGroup)
