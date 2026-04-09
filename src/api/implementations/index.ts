import {Layer} from "effect"
import {HttpApiBuilder} from "effect/unstable/httpapi"

import {Api as _} from "../interfaces"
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
import {AdminMiddlewareLive} from "./middlewares/admin"
import {AuthMiddlewareLive} from "./middlewares/auth"
import {AuthRoutes} from "./routes/auth"

export const Api = HttpApiBuilder.layer(_).pipe(
  Layer.provide(
    Layer.mergeAll(
      HealthGroup,
      ProfileGroup,
      SectionGroup,
      PostGroup,
      CommentGroup,
      VoteGroup,
      SearchGroup,
      NotificationGroup,
      ReportGroup,
      PointsGroup,
      AuthRoutes
    ).pipe(Layer.provideMerge(AdminGroup))
  ),
  Layer.provide(AuthMiddlewareLive),
  Layer.provide(AdminMiddlewareLive)
)
