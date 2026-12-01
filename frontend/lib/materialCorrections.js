import api from "./axios";

export const sendMaterialCorrection = async ({ recordId, ...body }) =>
  (await api.post(`/research/records/${encodeURIComponent(recordId)}/material-corrections`, body)).data;

export const getMaterialCorrections = async (page, signal) =>
  (await api.get("/research/material-corrections", { params: { page }, signal })).data;

export const decideMaterialCorrection = async ({ id, status }) =>
  (await api.post(`/research/material-corrections/${encodeURIComponent(id)}/decision`, { status })).data;
