FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY ["Benevolence.Shared/Benevolence.Shared.csproj", "Benevolence.Shared/"]
COPY ["Benevolence.Daily/Benevolence.Daily.csproj", "Benevolence.Daily/"]
RUN dotnet restore "Benevolence.Daily/Benevolence.Daily.csproj"

COPY ["Benevolence.Shared/", "Benevolence.Shared/"]
COPY ["Benevolence.Daily/", "Benevolence.Daily/"]
RUN dotnet publish "Benevolence.Daily/Benevolence.Daily.csproj" -c Release --no-restore -o /app/publish

FROM mcr.microsoft.com/dotnet/runtime:10.0
WORKDIR /app
RUN test -f /usr/share/zoneinfo/Pacific/Chatham && test -f /usr/share/zoneinfo/America/New_York
COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "Benevolence.Daily.dll"]
