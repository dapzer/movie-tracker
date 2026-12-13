export const MediaListsQueryKeys = {
  GET_ALL: "mediaList/getAll",
  GET_BY_ID: "mediaList/getById",
  GET_BY_USER_ID: "mediaList/getByUserId",
  CREATE: "mediaList/create",
  CLONE: "mediaList/clone",
  DELETE: "mediaList/delete",
  UPDATE: "mediaList/update",
  GENERATE_RECOMMENDATIONS: "mediaList/generateRecommendations",
  RECOMMENDATIONS_LIMIT: "mediaList/recommendationsLimit",
  CREATE_LIKE: "mediaList/createLike",
  DELETE_LIKE: "mediaList/deleteLike",
} as const
